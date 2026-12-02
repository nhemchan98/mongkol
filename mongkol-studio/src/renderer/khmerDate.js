const KM_DIGITS = ['០', '១', '២', '៣', '៤', '៥', '៦', '៧', '៨', '៩'];
const KM_DAYS = ['ថ្ងៃអាទិត្យ', 'ថ្ងៃចន្ទ', 'ថ្ងៃអង្គារ', 'ថ្ងៃពុធ', 'ថ្ងៃព្រហស្បតិ៍', 'ថ្ងៃសុក្រ', 'ថ្ងៃសៅរ៍'];
const EN_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const KM_MONTHS = ['មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា', 'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ'];
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const KM_ZODIAC = ['ជូត', 'ឆ្លូវ', 'ខាល', 'ថោះ', 'រោង', 'ម្សាញ់', 'មមី', 'មមែ', 'វក', 'រកា', 'ច', 'កុរ'];
const KM_LUNAR_MONTHS = ['មិគសិរ', 'បុស្ស', 'មាឃ', 'ផល្គុន', 'ចេត្រ', 'ពិសាខ', 'ជេស្ឋ', 'អាសាឍ', 'ស្រាពណ៍', 'ភទ្របទ', 'អស្សុជ', 'កត្តិក'];

export function toKhmerDigits(num) {
  return String(num).replace(/\d/g, d => KM_DIGITS[Number(d)]);
}

function enOrdinal(d) {
  if (d > 3 && d < 21) return d + 'th';
  switch (d % 10) {
    case 1: return d + 'st';
    case 2: return d + 'nd';
    case 3: return d + 'rd';
    default: return d + 'th';
  }
}

export function formatKhmerWeddingDate(isoDateStr) {
  const parts = String(isoDateStr || '2026-03-13').split('-').map(Number);
  const rawY = parts[0] && parts[0] >= 100 ? parts[0] : 2026;
  const rawM = parts[1] >= 1 && parts[1] <= 12 ? parts[1] : 3;
  const rawD = parts[2] >= 1 && parts[2] <= 31 ? parts[2] : 13;
  const dt = new Date(rawY, rawM - 1, rawD);
  dt.setFullYear(rawY);
  const y = dt.getFullYear();
  const m = dt.getMonth();
  const d = dt.getDate();
  const dow = dt.getDay();

  // Synodic lunar cycle estimate from known new moon (2024-01-11)
  const refNewMoon = Date.UTC(2024, 0, 11, 11, 57);
  const curUtc = Date.UTC(y, m, d, 12, 0);
  const synodic = 29.53058867;
  const daysSince = (curUtc - refNewMoon) / 86400000;
  let lunarAge = Math.floor(((daysSince % synodic) + synodic) % synodic) + 1;
  const phase = lunarAge <= 15
    ? `${toKhmerDigits(lunarAge)}កើត`
    : `${toKhmerDigits(Math.min(15, lunarAge - 15))}រោច`;

  // Anchor lunar month to this cycle's new moon so month rolls over on ១កើត
  const newMoonDate = new Date(curUtc - (lunarAge - 1) * 86400000);
  const nmMonth = newMoonDate.getUTCMonth();
  const nmDay = newMoonDate.getUTCDate();
  const lunarMonth = KM_LUNAR_MONTHS[(nmMonth + (nmDay >= 16 ? 2 : 1)) % 12];

  // Khmer Zodiac changes around mid-April (Khmer New Year); Buddhist Era shifts after Visakha Bochea (~May)
  const isBeforeNewYear = m < 3 || (m === 3 && d < 14);
  const isBeforeVisakha = m < 4 || (m === 4 && d < 15);
  const beYear = y + (isBeforeVisakha ? 543 : 544);
  const zodiacIdx = ((y - (isBeforeNewYear ? 1 : 0)) - 2020) % 12;
  const zodiac = KM_ZODIAC[(zodiacIdx + 12) % 12];

  return {
    dayKm: KM_DAYS[dow],
    dateKm: toKhmerDigits(d),
    monthYearKm: `ខែ${KM_MONTHS[m]} ឆ្នាំ${toKhmerDigits(y)}`,
    solarFullKm: `${KM_DAYS[dow]} ទី${toKhmerDigits(d)} ខែ${KM_MONTHS[m]} ឆ្នាំ${toKhmerDigits(y)}`,
    lunarLine1: `ត្រូវនឹងថ្ងៃ ${phase} ខែ${lunarMonth} ឆ្នាំ${zodiac}`,
    lunarLine2: `ព.ស ${toKhmerDigits(beYear)}`,
    englishDate: `On ${EN_DAYS[dow]}, ${enOrdinal(d)} ${EN_MONTHS[m]}, ${y}`
  };
}
