use std::env;
use std::io::{self, BufReader, BufWriter, Read, Write};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::Instant;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

fn new_ffmpeg_cmd(ffmpeg_bin: &str) -> Command {
    let mut cmd = Command::new(ffmpeg_bin);
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

fn escape_json_str(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 8);
    for ch in s.chars() {
        match ch {
            '\\' => out.push_str("\\\\"),
            '"' => out.push_str("\\\""),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push(' '),
            c => out.push(c),
        }
    }
    out
}

fn select_h264_level(width: u32, height: u32, fps: u32) -> &'static str {
    let max_dim = width.max(height);
    let pixels = (width as u64) * (height as u64);
    if max_dim >= 3840 || pixels > 2_228_224 {
        if fps > 30 {
            "5.2"
        } else {
            "5.1"
        }
    } else if fps > 30 || max_dim > 1920 || height > 1088 {
        "4.2"
    } else {
        "4.1"
    }
}

/// Detect best available H.264 encoder in FFmpeg at the exact target resolution, FPS, and H.264 level
fn test_hw_encoder(ffmpeg_bin: &str, encoder: &str, width: u32, height: u32, fps: u32, level: &str) -> bool {
    let w = (width.max(256) / 2) * 2;
    let h = (height.max(256) / 2) * 2;
    let r = fps.max(1);
    let src = format!("color=c=black:s={}x{}:r={}:d=0.05", w, h, r);
    let test = new_ffmpeg_cmd(ffmpeg_bin)
        .args([
            "-hide_banner", "-loglevel", "error",
            "-f", "lavfi", "-i", src.as_str(),
            "-c:v", encoder,
            "-pix_fmt", "yuv420p",
            "-profile:v", "high",
            "-level:v", level,
            "-f", "null", "-"
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
    matches!(test, Ok(s) if s.success())
}

fn detect_encoder(
    ffmpeg_bin: &str,
    quality: &str,
    is_4k: bool,
    width: u32,
    height: u32,
    fps: u32,
    level: &str,
) -> (&'static str, Vec<String>) {
    let (target_br, max_br, buf_br, cq_nv, crf_x264) = if is_4k {
        match quality {
            "high" => ("45M", "65M", "80M", "19", "18"),
            "fast" => ("22M", "32M", "40M", "24", "23"),
            _ => ("35M", "50M", "64M", "21", "20"),
        }
    } else {
        match quality {
            "high" => ("16M", "24M", "32M", "19", "18"),
            "fast" => ("7M", "10M", "14M", "24", "23"),
            _ => ("12M", "18M", "24M", "21", "20"),
        }
    };
    let out = new_ffmpeg_cmd(ffmpeg_bin)
        .args(["-hide_banner", "-encoders"])
        .output();

    if let Ok(output) = out {
        let text = String::from_utf8_lossy(&output.stdout);
        #[cfg(target_os = "macos")]
        {
            if text.contains("h264_videotoolbox") && test_hw_encoder(ffmpeg_bin, "h264_videotoolbox", width, height, fps, level) {
                return ("h264_videotoolbox", vec!["-b:v".into(), target_br.into(), "-maxrate".into(), max_br.into(), "-allow_sw".into(), "1".into()]);
            }
        }
        #[cfg(target_os = "windows")]
        {
            if text.contains("h264_nvenc") && test_hw_encoder(ffmpeg_bin, "h264_nvenc", width, height, fps, level) {
                return ("h264_nvenc", vec!["-preset".into(), "p2".into(), "-rc".into(), "vbr".into(), "-cq".into(), cq_nv.into(), "-b:v".into(), target_br.into(), "-maxrate".into(), max_br.into(), "-bufsize".into(), buf_br.into()]);
            }
            if text.contains("h264_qsv") && test_hw_encoder(ffmpeg_bin, "h264_qsv", width, height, fps, level) {
                return ("h264_qsv", vec!["-preset".into(), "veryfast".into(), "-global_quality".into(), cq_nv.into(), "-b:v".into(), target_br.into(), "-maxrate".into(), max_br.into()]);
            }
            if text.contains("h264_amf") && test_hw_encoder(ffmpeg_bin, "h264_amf", width, height, fps, level) {
                return ("h264_amf", vec!["-quality".into(), "balanced".into(), "-rc".into(), "vbr_peak".into(), "-b:v".into(), target_br.into(), "-maxrate".into(), max_br.into()]);
            }
        }
    }
    ("libx264", vec!["-preset".into(), "veryfast".into(), "-crf".into(), crf_x264.into(), "-maxrate".into(), max_br.into(), "-bufsize".into(), buf_br.into(), "-threads".into(), "0".into()])
}

fn cmd_probe(ffmpeg_bin: &str) {
    let ver = new_ffmpeg_cmd(ffmpeg_bin).arg("-version").output();
    let has_ffmpeg = ver.is_ok();
    let (encoder, _) = if has_ffmpeg {
        detect_encoder(ffmpeg_bin, "balanced", false, 1920, 1080, 30, "4.1")
    } else {
        ("none", vec![])
    };
    println!(
        "{{\"ok\":{},\"ffmpeg\":{},\"encoder\":\"{}\",\"os\":\"{}\",\"arch\":\"{}\"}}",
        has_ffmpeg,
        has_ffmpeg,
        encoder,
        env::consts::OS,
        env::consts::ARCH
    );
}

/// High-throughput length-prefixed JPEG frame pipe -> FFmpeg MP4 muxer
/// Protocol on stdin: repeated [u32 little-endian frame_len][frame_len bytes of JPEG]
/// EOF ends the stream cleanly.
fn cmd_render(args: &[String]) -> Result<(), String> {
    let mut output_path = String::new();
    let mut audio_path = String::new();
    let mut fps: u32 = 30;
    let mut total_frames: u32 = 1800;
    let mut ffmpeg_bin = String::from("ffmpeg");
    let mut quality = String::from("balanced");
    let mut res_tier: u32 = 1080;
    let mut width_arg: u32 = 0;
    let mut height_arg: u32 = 0;
    let mut use_hw = true;

    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--output" if i + 1 < args.len() => { output_path = args[i + 1].clone(); i += 2; }
            "--audio" if i + 1 < args.len() => { audio_path = args[i + 1].clone(); i += 2; }
            "--fps" if i + 1 < args.len() => { fps = args[i + 1].parse().unwrap_or(30); i += 2; }
            "--frames" if i + 1 < args.len() => { total_frames = args[i + 1].parse().unwrap_or(1800); i += 2; }
            "--ffmpeg" if i + 1 < args.len() => { ffmpeg_bin = args[i + 1].clone(); i += 2; }
            "--quality" if i + 1 < args.len() => { quality = args[i + 1].clone(); i += 2; }
            "--res" if i + 1 < args.len() => { res_tier = args[i + 1].parse().unwrap_or(1080); i += 2; }
            "--width" if i + 1 < args.len() => { width_arg = args[i + 1].parse().unwrap_or(0); i += 2; }
            "--height" if i + 1 < args.len() => { height_arg = args[i + 1].parse().unwrap_or(0); i += 2; }
            "--no-hw" => { use_hw = false; i += 1; }
            _ => { i += 1; }
        }
    }

    if output_path.is_empty() {
        return Err("Missing --output argument".into());
    }

    let is_4k = res_tier >= 2160 || width_arg.max(height_arg) >= 3840;
    let target_w = if width_arg > 0 { width_arg } else if is_4k { 3840 } else if res_tier <= 720 { 1280 } else { 1920 };
    let target_h = if height_arg > 0 { height_arg } else if is_4k { 2160 } else if res_tier <= 720 { 720 } else { 1080 };
    let h264_level = select_h264_level(target_w, target_h, fps);

    let (encoder, enc_flags) = if use_hw {
        detect_encoder(&ffmpeg_bin, quality.as_str(), is_4k, target_w, target_h, fps, h264_level)
    } else {
        let (max_br, buf_br, crf_x264) = if is_4k {
            match quality.as_str() {
                "high" => ("65M", "80M", "18"),
                "fast" => ("32M", "40M", "23"),
                _ => ("50M", "64M", "20"),
            }
        } else {
            match quality.as_str() {
                "high" => ("24M", "32M", "18"),
                "fast" => ("10M", "14M", "23"),
                _ => ("18M", "24M", "20"),
            }
        };
        ("libx264", vec!["-preset".into(), "veryfast".into(), "-crf".into(), crf_x264.into(), "-maxrate".into(), max_br.into(), "-bufsize".into(), buf_br.into(), "-threads".into(), "0".into()])
    };

    let mut ff_args: Vec<String> = vec![
        "-y".into(),
        "-hide_banner".into(),
        "-loglevel".into(), "error".into(),
        "-threads".into(), "0".into(),
        "-filter_threads".into(), "0".into(),
        "-f".into(), "image2pipe".into(),
        "-vcodec".into(), "mjpeg".into(),
        "-framerate".into(), fps.to_string(),
        "-i".into(), "-".into(),
    ];

    if !audio_path.is_empty() {
        ff_args.extend(["-stream_loop".into(), "-1".into(), "-i".into(), audio_path.clone()]);
    }

    ff_args.extend(["-map".into(), "0:v:0".into()]);
    if !audio_path.is_empty() {
        ff_args.extend(["-map".into(), "1:a:0?".into()]);
    }

    ff_args.extend([
        "-vf".into(),
        "scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p".into(),
        "-c:v".into(),
        encoder.into(),
    ]);
    for f in enc_flags {
        ff_args.push(f);
    }
    ff_args.extend([
        "-pix_fmt".into(), "yuv420p".into(),
        "-profile:v".into(), "high".into(),
        "-level:v".into(), h264_level.into(),
        "-g".into(), (fps * 2).to_string(),
        "-colorspace".into(), "bt709".into(),
        "-color_primaries".into(), "bt709".into(),
        "-color_trc".into(), "bt709".into(),
        "-color_range".into(), "tv".into(),
    ]);

    if !audio_path.is_empty() {
        let vid_secs = (total_frames.max(1) as f64) / (fps.max(1) as f64);
        ff_args.extend([
            "-c:a".into(), "aac".into(),
            "-ar".into(), "48000".into(),
            "-ac".into(), "2".into(),
            "-b:a".into(), "192k".into(),
            "-t".into(), format!("{:.3}", vid_secs),
        ]);
    }

    ff_args.extend(["-movflags".into(), "+faststart".into(), output_path.clone()]);

    let mut child = new_ffmpeg_cmd(&ffmpeg_bin)
        .args(&ff_args)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to spawn ffmpeg ({}): {}", ffmpeg_bin, e))?;

    let child_stdin = child.stdin.take().ok_or("Failed to open ffmpeg stdin")?;
    let (tx, rx) = mpsc::sync_channel::<Vec<u8>>(64);

    // Dedicated writer thread so reading from Electron & writing to FFmpeg run concurrently
    let writer_handle = thread::spawn(move || -> io::Result<()> {
        let mut writer = BufWriter::with_capacity(512 * 1024, child_stdin);
        while let Ok(frame_buf) = rx.recv() {
            writer.write_all(&frame_buf)?;
        }
        writer.flush()?;
        Ok(())
    });

    let stdin = io::stdin();
    let mut reader = BufReader::with_capacity(512 * 1024, stdin.lock());
    let mut len_buf = [0u8; 4];
    let mut count: u32 = 0;
    let start = Instant::now();

    println!(
        "{{\"event\":\"start\",\"encoder\":\"{}\",\"total\":{}}}",
        encoder, total_frames
    );
    let _ = io::stdout().flush();

    loop {
        match reader.read_exact(&mut len_buf) {
            Ok(_) => {}
            Err(e) if e.kind() == io::ErrorKind::UnexpectedEof => break,
            Err(e) => return Err(format!("Stdin read error: {}", e)),
        }
        let frame_len = u32::from_le_bytes(len_buf) as usize;
        if frame_len == 0 {
            break;
        }
        let mut frame = vec![0u8; frame_len];
        if let Err(e) = reader.read_exact(&mut frame) {
            drop(tx);
            let _ = child.kill();
            let _ = child.wait();
            return Err(format!("Frame read error: {}", e));
        }

        if tx.send(frame).is_err() {
            let output = child.wait_with_output();
            if let Ok(out) = output {
                let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
                if !err.is_empty() {
                    return Err(format!("FFmpeg closed early: {}", err));
                }
            }
            return Err("FFmpeg writer channel closed unexpectedly".to_string());
        }
        count += 1;

        if count == 1 || count % 5 == 0 || count == total_frames {
            let elapsed = start.elapsed().as_secs_f64().max(0.001);
            let cur_fps = (count as f64) / elapsed;
            let pct = ((count as f64) / (total_frames.max(1) as f64) * 100.0).min(100.0);
            let eta = if cur_fps > 0.0 && total_frames > count {
                ((total_frames - count) as f64) / cur_fps
            } else {
                0.0
            };
            println!(
                "{{\"event\":\"progress\",\"frame\":{},\"total\":{},\"percent\":{:.1},\"fps\":{:.1},\"eta\":{:.1}}}",
                count, total_frames, pct, cur_fps, eta
            );
            let _ = io::stdout().flush();
        }
    }

    drop(tx);
    writer_handle
        .join()
        .map_err(|_| "Writer thread panicked".to_string())?
        .map_err(|e| format!("FFmpeg pipe write error: {}", e))?;

    let output = child.wait_with_output().map_err(|e| format!("FFmpeg wait error: {}", e))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(format!("FFmpeg failed: {}", err.trim()));
    }

    let elapsed = start.elapsed().as_secs_f64();
    println!(
        "{{\"event\":\"done\",\"frames\":{},\"elapsed\":{:.2},\"encoder\":\"{}\"}}",
        count, elapsed, encoder
    );
    let _ = io::stdout().flush();
    Ok(())
}

fn main() {
    let args: Vec<String> = env::args().collect();
    if args.len() < 2 {
        eprintln!("Usage: mongkol-render-core <probe|render> [options]");
        std::process::exit(1);
    }

    match args[1].as_str() {
        "probe" => {
            let ff = if args.get(2).map(|s| s.as_str()) == Some("--ffmpeg") {
                args.get(3).map(|s| s.as_str()).unwrap_or("ffmpeg")
            } else {
                args.get(2).map(|s| s.as_str()).unwrap_or("ffmpeg")
            };
            cmd_probe(ff);
        }
        "render" => {
            if let Err(e) = cmd_render(&args[2..]) {
                eprintln!("{{\"event\":\"error\",\"message\":\"{}\"}}", escape_json_str(&e));
                std::process::exit(1);
            }
        }
        _ => {
            eprintln!("Unknown command: {}", args[1]);
            std::process::exit(1);
        }
    }
}
