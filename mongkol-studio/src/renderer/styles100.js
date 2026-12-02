// 100 Unique Khmer Wedding Styles — Traditional Khmer, Luxury Night, Floral Romantic & Modern Khmer Fusion
// Each style has distinct color palettes, particle atmosphere, frame geometry, corner kbach & typography harmony.

export const STYLE_CATEGORIES = [
  { id: 'all', lucide: 'grid-3x3', km: 'ទាំងអស់ (១០០)', en: 'All Styles (100)', zh: '全部婚礼 (100)' },
  { id: 'khmer', lucide: 'landmark', km: 'បុរាណខ្មែរ', en: 'Traditional Khmer', zh: '高棉传统婚礼' },
  { id: 'luxury', lucide: 'crown', km: 'រាជវង្ស & ប្រណីត', en: 'Royal Wedding', zh: '奢华婚宴夜' },
  { id: 'floral', lucide: 'flower-2', km: 'ផ្កា & រ៉ូមែនទិក', en: 'Floral & Romantic', zh: '浪漫花艺婚礼' },
  { id: 'modern', lucide: 'sparkles', km: 'សម័យទំនើបខ្មែរ', en: 'Modern Khmer', zh: '现代高棉婚礼' }
];

const RAW_STYLES = [
  // =========================================================================
  // 1. បុរាណខ្មែរ — TRADITIONAL KHMER (01 - 25)
  // =========================================================================
  ['ក្រហមចាស់រាជវាំង', 'Royal Burgundy', 'khmer', ['#75122b','#3d0716','#170208'], false, '#f2c96b', '#ffdf9e', 'gold', '#ffecc4', 'sparkles', 'khmerArch', 'kbach', 'goldFlash'],
  ['ក្បាច់អង្គរមាស', 'Angkor Golden Kbach', 'khmer', ['#5c3d0c','#2e1c04','#120a01'], false, '#ffd666', '#fff0b3', 'gold', '#fff3cc', 'goldLeaves', 'templeLotus', 'kbach', 'goldFlash'],
  ['ផ្កាឈូកសិរី', 'Royal Pink Lotus', 'khmer', ['#fff1f6','#f2c8d8','#b87c97'], true, '#d99e26', '#ff8fb8', 'gold', '#6b2844', 'sakura', 'circleFloral', 'kbach', 'softBloom'],
  ['មរកតរាជវាំង', 'Khmer Jade Palace', 'khmer', ['#0e5946','#063026','#02120e'], false, '#f2cc6b', '#87e8c9', 'gold', '#e2faef', 'sparkles', 'khmerArch', 'kbach', 'goldFlash'],
  ['សំពត់ហូលមាស', 'Sampot Hol Silk', 'khmer', ['#6b1c3b','#380c1e','#14030a'], false, '#f7c954', '#e86f99', 'gold', '#ffe8d6', 'goldLeaves', 'hexagonFloral', 'kbach', 'goldFlash'],
  ['អប្សរារាំរបាំ', 'Golden Apsara Dance', 'khmer', ['#633f14','#331e07','#120902'], false, '#f7d06b', '#ffb86c', 'gold', '#ffefd1', 'sparkles', 'baroqueDouble', 'kbach', 'goldFlash'],
  ['ប្រាសាទបាយ័នថ្ងៃរះ', 'Bayon Sunrise', 'khmer', ['#82441e','#421e0c','#1a0903'], false, '#ffcf6b', '#ffa366', 'gold', '#fff0d9', 'lanterns', 'templeLotus', 'kbach', 'softBloom'],
  ['ចតុមុខសិរីមង្គល', 'Chaktomuk Heritage', 'khmer', ['#1b3b6f','#0d2042','#040b1a'], false, '#f2ca68', '#99c4ff', 'gold', '#e6f0ff', 'sparkles', 'khmerArch', 'kbach', 'goldFlash'],
  ['មាសសុទ្ធភ្នំពេញ', 'Phnom Penh Gold', 'khmer', ['#4f3808','#261a03','#0f0901'], false, '#ffe078', '#ffd04d', 'gold', '#fff6d6', 'goldLeaves', 'diamondLuxe', 'kbach', 'goldFlash'],
  ['ក្រមាខ្មែរប្រណីត', 'Crimson Krama Silk', 'khmer', ['#801922','#450a10','#1a0305'], false, '#f5c762', '#ff8a8a', 'gold', '#ffece6', 'rosePetals', 'splitCard', 'kbach', 'silkWipe'],
  ['ផ្ការំដួលក្រអូប', 'Rumduol Blossom', 'khmer', ['#fff8e6','#edd9a8','#b59457'], true, '#b87d14', '#ffe28a', 'gold', '#4f3506', 'goldLeaves', 'circleFloral', 'kbach', 'softBloom'],
  ['ព្រះបរមរាជវាំង', 'Royal Palace Saffron', 'khmer', ['#8a4b08','#4a2502','#1c0d01'], false, '#ffe17d', '#ffae42', 'gold', '#fff5d6', 'lanterns', 'templeLotus', 'kbach', 'goldFlash'],
  ['ទន្លេមេគង្គមាស', 'Mekong Golden Dusk', 'khmer', ['#5e2a38','#2e121e','#12050b'], false, '#f5c469', '#ff9e7d', 'gold', '#ffeae0', 'fireflies', 'ovalGold', 'kbach', 'softBloom'],
  ['ក្បាច់ភ្ញីទេស', 'Phni Tes Filigree', 'khmer', ['#1c423b','#0c2420','#030f0d'], false, '#f2ca6b', '#73c7b4', 'gold', '#e6faf5', 'sparkles', 'baroqueDouble', 'kbach', 'goldFlash'],
  ['សូត្រមាសតាកែវ', 'Takeo Golden Silk', 'khmer', ['#704a10','#382305','#140c01'], false, '#ffda75', '#f5b041', 'gold', '#fff4d4', 'goldLeaves', 'hexagonFloral', 'kbach', 'silkWipe'],
  ['បុប្ផាអង្គរ', 'Angkor Flora Cream', 'khmer', ['#faf3e6','#e3d0b3','#ab9068'], true, '#b57b18', '#e8a87c', 'gold', '#4a3110', 'sakura', 'polaroid3d', 'kbach', 'softBloom'],
  ['ស្វាយរាជវង្ស', 'Royal Plum Kbach', 'khmer', ['#4d194d','#260a29','#0f0312'], false, '#f5cc6c', '#d99be6', 'gold', '#f7e6ff', 'sparkles', 'khmerArch', 'kbach', 'goldFlash'],
  ['នាគមាសសិរី', 'Golden Naga Crest', 'khmer', ['#18304a','#0a1829','#030812'], false, '#ffd566', '#66b3ff', 'gold', '#e8f4ff', 'lanterns', 'templeLotus', 'kbach', 'goldFlash'],
  ['សុវណ្ណភូមិ', 'Suvarnabhumi Gold', 'khmer', ['#693616','#361908','#140802'], false, '#ffcf61', '#f09c59', 'gold', '#fff0e0', 'goldLeaves', 'diamondLuxe', 'kbach', 'goldFlash'],
  ['ឈូកសបរិសុទ្ធ', 'Pure White Lotus', 'khmer', ['#ffffff','#ebe6dc','#bfb4a3'], true, '#b8861e', '#f5d284', 'gold', '#45351a', 'sparkles', 'circleFloral', 'kbach', 'softBloom'],
  ['មង្គលកន្សែងសូត្រ', 'Silk Scarf Heritage', 'khmer', ['#7a2240','#3d0d20','#17040b'], false, '#f5ce6e', '#ff99b8', 'rose', '#ffe8f0', 'sakura', 'ovalGold', 'kbach', 'goldFlash'],
  ['វត្តភ្នំរាត្រី', 'Wat Phnom Twilight', 'khmer', ['#242052','#110e2e','#060414'], false, '#f7d06b', '#a89eff', 'gold', '#ecebff', 'fireflies', 'khmerArch', 'kbach', 'goldFlash'],
  ['កេសរកូលមាស', 'Golden Orchid Khmer', 'khmer', ['#59233c','#2e0f1e','#12040b'], false, '#ffd670', '#f7a1c4', 'gold', '#ffebf3', 'rosePetals', 'baroqueDouble', 'kbach', 'softBloom'],
  ['ភ្នំគូលែនបៃតង', 'Kulen Emerald Mist', 'khmer', ['#144d38','#09291d','#02100b'], false, '#f0c869', '#8ce0b8', 'gold', '#e3faef', 'fireflies', 'hexagonFloral', 'kbach', 'softBloom'],
  ['សិរីសួស្ដីមហានគរ', 'Mohanokor Grand', 'khmer', ['#66111e','#33060d','#120104'], false, '#ffe07d', '#ff9980', 'gold', '#fff2e6', 'lanterns', 'templeLotus', 'kbach', 'goldFlash'],

  // =========================================================================
  // 2. ប្រណីតរាត្រី — ROYAL & LUXURY NIGHT (26 - 50)
  // =========================================================================
  ['ប្រាក់ចន្ទ័រាត្រី', 'Silver Moon Night', 'luxury', ['#1e3a6e','#0d1d3d','#050a18'], false, '#d4e6ff', '#8fb8ff', 'silver', '#e6f2ff', 'sparkles', 'circleFloral', 'artdeco', 'softBloom'],
  ['ស្លឹកមាសធ្លាក់', 'Golden Leaves Luxe', 'luxury', ['#593d18','#2b1b0a','#100903'], false, '#f5cc66', '#ffe494', 'gold', '#fff0c4', 'goldLeaves', 'polaroid3d', 'artdeco', 'goldFlash'],
  ['ខ្មៅមាសស៊ីណេម៉ា', 'Black Gold Cinema', 'luxury', ['#262118','#120f0a','#050403'], false, '#f7d06b', '#fff0b3', 'gold', '#f7ebd0', 'sparkles', 'diamondLuxe', 'artdeco', 'goldFlash'],
  ['រាត្រីផ្កាយភ្លឺ', 'Starry Midnight', 'luxury', ['#192554','#0a102b','#030512'], false, '#ffe38a', '#9eb8ff', 'gold', '#e8eeff', 'sparkles', 'ovalGold', 'minimal', 'softBloom'],
  ['ពន្លឺអូរ៉ូរ៉ា', 'Aurora Dream', 'luxury', ['#124a59','#0c2442','#040a1a'], false, '#8cf5e1', '#b399ff', 'silver', '#e6fffb', 'fireflies', 'hexagonFloral', 'minimal', 'softBloom'],
  ['កុលាបក្រហមរាត្រី', 'Midnight Red Rose', 'luxury', ['#660a1c','#30030c','#0f0104'], false, '#f2c464', '#ff5978', 'gold', '#ffe6eb', 'rosePetals', 'heartWreath', 'artdeco', 'goldFlash'],
  ['ព្រិលប្រាក់រាត្រី', 'Silver Snow Gala', 'luxury', ['#243b59','#122036','#060c17'], false, '#e3f0ff', '#a3c8f5', 'silver', '#f0f7ff', 'snow', 'circleFloral', 'artdeco', 'softBloom'],
  ['ភ្លើងគោមមេឃ', 'Sky Lanterns Night', 'luxury', ['#3d2342','#1c0e24','#09040d'], false, '#ffcc66', '#ff944d', 'gold', '#fff0db', 'lanterns', 'khmerArch', 'kbach', 'goldFlash'],
  ['អំពិលអំពែករាត្រី', 'Fireflies Enchanted', 'luxury', ['#143b2c','#081f17','#020a07'], false, '#e6f58c', '#85e0a3', 'gold', '#f2ffe6', 'fireflies', 'ovalGold', 'floral', 'softBloom'],
  ['ស្វាយភ្លឺចែងចាំង', 'Purple Glitter Royal', 'luxury', ['#4b1c6e','#240b38','#0d0317'], false, '#f5d27a', '#d99eff', 'gold', '#f5e8ff', 'sparkles', 'baroqueDouble', 'artdeco', 'goldFlash'],
  ['ខៀវត្បូងកណ្ដៀង', 'Sapphire Royale', 'luxury', ['#102d69','#071638','#020714'], false, '#f2cc6b', '#6ea8ff', 'gold', '#e8f1ff', 'sparkles', 'templeLotus', 'artdeco', 'goldFlash'],
  ['សំប៉ាញប្រណីត', 'Champagne Gala', 'luxury', ['#4d3d29','#261d12','#0f0b06'], false, '#f7dfa4', '#fff2cc', 'gold', '#fff8e6', 'sparkles', 'splitCard', 'artdeco', 'goldFlash'],
  ['មរកតរាត្រី', 'Emerald Night Luxe', 'luxury', ['#0a473a','#04241d','#010d0a'], false, '#f5d06e', '#6ee0c2', 'gold', '#e3fff7', 'goldLeaves', 'diamondLuxe', 'artdeco', 'goldFlash'],
  ['បៃតងទឹកសមុទ្រ', 'Teal Luxe Velvet', 'luxury', ['#0e4752','#06242b','#020d10'], false, '#f2cc72', '#7de0f0', 'gold', '#e6fbff', 'sparkles', 'hexagonFloral', 'artdeco', 'softBloom'],
  ['ពេជ្រភ្លឺចិញ្ចាច', 'Diamond Frost', 'luxury', ['#2b3547','#141a26','#06080d'], false, '#ffffff', '#c7deff', 'silver', '#f2f7ff', 'snow', 'diamondLuxe', 'minimal', 'softBloom'],
  ['មាសរោមបក្សី', 'Obsidian Gold Feather', 'luxury', ['#211c19','#0f0c0b','#050403'], false, '#ffcf66', '#e6a84c', 'gold', '#fff2d6', 'goldLeaves', 'baroqueDouble', 'artdeco', 'goldFlash'],
  ['រាត្រីកាឡាក់ស៊ី', 'Velvet Galaxy', 'luxury', ['#2a1a5e','#120a30','#050212'], false, '#e3d1ff', '#99b8ff', 'silver', '#f2ebff', 'sparkles', 'circleFloral', 'minimal', 'softBloom'],
  ['ស្រាក្រហមប្រណីត', 'Merlot Velvet Gold', 'luxury', ['#591026','#2b0511','#0f0105'], false, '#f2c86b', '#ff80a0', 'gold', '#ffebf0', 'rosePetals', 'ovalGold', 'artdeco', 'goldFlash'],
  ['ទង់ដែងភ្លឺរលោង', 'Bronze Cinema Glow', 'luxury', ['#4f2a14','#261308','#0d0602'], false, '#f7b97c', '#ffd9a8', 'rose', '#ffefe0', 'goldLeaves', 'polaroid3d', 'artdeco', 'goldFlash'],
  ['រាត្រីគុជខ្យង', 'Black Pearl Elegance', 'luxury', ['#292d36','#13161c','#06070a'], false, '#f0e6d2', '#c7d4eb', 'silver', '#f5f2eb', 'sparkles', 'splitCard', 'minimal', 'silkWipe'],
  ['ខៀវរាត្រីមាស', 'Navy Gold Aristocrat', 'luxury', ['#122247','#081024','#02050d'], false, '#f7d06b', '#ffebad', 'gold', '#fff5d9', 'sparkles', 'khmerArch', 'artdeco', 'goldFlash'],
  ['កាហ្វេមាស', 'Espresso Gold Luxe', 'luxury', ['#422a1c','#1f130c','#0a0603'], false, '#f2c76b', '#ffdca3', 'gold', '#fff2de', 'goldLeaves', 'hexagonFloral', 'artdeco', 'goldFlash'],
  ['ត្បូងទទឹមរាត្រី', 'Ruby Crown Night', 'luxury', ['#730d27','#380412','#140106'], false, '#ffd978', '#ff6b8f', 'gold', '#ffebf0', 'sparkles', 'templeLotus', 'kbach', 'goldFlash'],
  ['ពន្លឺច័ន្ទមាស', 'Golden Eclipse', 'luxury', ['#3b2d18','#1a1208','#080502'], false, '#ffe082', '#ffb84d', 'gold', '#fff5d6', 'lanterns', 'circleFloral', 'artdeco', 'goldFlash'],
  ['រាត្រីសុបិន្តស្នេហ៍', 'Midnight Romance', 'luxury', ['#2e1945','#160a24','#07030d'], false, '#ffd1dc', '#f5c77e', 'rose', '#fff0f5', 'hearts', 'heartWreath', 'floral', 'softBloom'],

  // =========================================================================
  // 3. ផ្កា & រ៉ូមែនទិក — FLORAL & ROMANTIC (51 - 75)
  // =========================================================================
  ['ផ្កាសាគូរ៉ាស៊ីជម្ពូ', 'Sakura Pink Blossom', 'floral', ['#fff4f7','#f2d3de','#c99ab0'], true, '#d49422', '#ff8fb8', 'gold', '#6b2844', 'sakura', 'circleFloral', 'floral', 'softBloom'],
  ['សួនផ្កាឡាវេនឌ័រ', 'Lavender Garden', 'floral', ['#f7f2ff','#dfd0f5','#b098d4'], true, '#9e6b18', '#b88cff', 'gold', '#452b6e', 'sakura', 'ovalGold', 'floral', 'softBloom'],
  ['ផ្កាកុលាបពណ៌ស', 'White Rose Heaven', 'floral', ['#ffffff','#f2ede6','#d4cabd'], true, '#c48f24', '#f5d284', 'gold', '#54422a', 'rosePetals', 'baroqueDouble', 'floral', 'softBloom'],
  ['ផ្កាប៉េសផ្អែមល្ហែម', 'Peach Blossom Love', 'floral', ['#fff5ed','#f7d9c4','#d9a689'], true, '#c98228', '#ff9e7d', 'rose', '#6e361c', 'sakura', 'hexagonFloral', 'floral', 'softBloom'],
  ['ផ្កាម្លិះក្រអូប', 'Jasmine Ivory Dew', 'floral', ['#fcfff5','#e6f0d8','#b8cc9f'], true, '#b5841d', '#8bc478', 'gold', '#354d24', 'fireflies', 'circleFloral', 'floral', 'softBloom'],
  ['ផ្កាភីអូនីស៊ីជម្ពូ', 'Peony Blush Romance', 'floral', ['#fff0f5','#f5c4d6','#cf8aa5'], true, '#c48322', '#ff7aa8', 'rose', '#6e2240', 'rosePetals', 'heartWreath', 'floral', 'softBloom'],
  ['ផ្កាអ័រគីដេស', 'White Orchid Grace', 'floral', ['#fafaff','#e3e6f5','#b7bed9'], true, '#b08424', '#9aa8e0', 'gold', '#333b5c', 'sparkles', 'polaroid3d', 'floral', 'softBloom'],
  ['ភ្លៀងផ្កាសាគូរ៉ា', 'Cherry Petal Rain', 'floral', ['#ffeef4','#edc0d2','#b87b95'], true, '#c98b1e', '#ff85b3', 'gold', '#63243e', 'sakura', 'splitCard', 'floral', 'softBloom'],
  ['សួនផ្កាថ្ងៃរៀបលិច', 'Sunset Rose Garden', 'floral', ['#69283b','#381220','#17060c'], false, '#ffd17a', '#ff85a1', 'rose', '#ffebf0', 'rosePetals', 'hexagonFloral', 'floral', 'goldFlash'],
  ['ផ្កាខាមីលាពណ៌ក្រែម', 'Camellia Cream', 'floral', ['#fffaf2','#f0e2cc','#ccb493'], true, '#b87f1a', '#e8b074', 'gold', '#593c14', 'goldLeaves', 'baroqueDouble', 'floral', 'softBloom'],
  ['ផ្កាលីឡាក់ស្វាយស្រាល', 'Lilac Whisper', 'floral', ['#faf5ff','#e8d6fa','#bf9ee0'], true, '#b07b20', '#c78cff', 'gold', '#4f2c73', 'sakura', 'diamondLuxe', 'floral', 'softBloom'],
  ['ផ្កាឈូករ័ត្នរីក', 'Golden Daisy Field', 'floral', ['#fffbe6','#f5e6a8','#ccb25e'], true, '#a6700c', '#ffcf4d', 'gold', '#543805', 'goldLeaves', 'polaroid3d', 'floral', 'softBloom'],
  ['ផ្កាកុលាបមាស', 'Rose Gold Bouquet', 'floral', ['#5e2a32','#301218','#140609'], false, '#ffcca8', '#ff94a8', 'rose', '#fff0eb', 'rosePetals', 'circleFloral', 'floral', 'goldFlash'],
  ['ផ្កាព្រៃបៃតងខ្ចី', 'Botanical Sage Bloom', 'floral', ['#f2f7f2','#d4e3d4','#9eb89e'], true, '#a6791c', '#73a873', 'gold', '#284528', 'fireflies', 'ovalGold', 'floral', 'softBloom'],
  ['ផ្កាទូលីបនិទាឃរដូវ', 'Spring Tulip Pastel', 'floral', ['#fff5f8','#fae0d4','#d9b0a3'], true, '#c28025', '#ff9985', 'rose', '#633024', 'sakura', 'splitCard', 'floral', 'softBloom'],
  ['ផ្កាអំពិលផ្អែម', 'Sweet Blossom Mist', 'floral', ['#fff8fa','#f2dce4','#c9a3b3'], true, '#bd8524', '#f29bc0', 'gold', '#5e2c42', 'hearts', 'heartWreath', 'floral', 'softBloom'],
  ['សួនស្នេហ៍រ៉ូមែនទិក', 'Secret Garden Glow', 'floral', ['#1c4538','#0d261e','#04100c'], false, '#f7d47c', '#ff9eb8', 'gold', '#ebfff7', 'fireflies', 'khmerArch', 'floral', 'softBloom'],
  ['ផ្កាម៉ាញ៉ូលីយ៉ា', 'Magnolia Ivory Silk', 'floral', ['#fffdf7','#f2eadc','#cfc1aa'], true, '#b5801e', '#e6b89c', 'gold', '#4f3920', 'sakura', 'templeLotus', 'floral', 'softBloom'],
  ['ផ្កាកុលាបផ្កាឈូក', 'Coral Rose Dream', 'floral', ['#fff2f0','#f7cdc7','#d4928a'], true, '#b8761c', '#ff8578', 'rose', '#662822', 'rosePetals', 'circleFloral', 'floral', 'softBloom'],
  ['ផ្កាវីស្តារៀ', 'Wisteria Cascade', 'floral', ['#f5f0ff','#dcd0f7','#ac96db'], true, '#9c6e1c', '#b38aff', 'gold', '#3e276b', 'sakura', 'baroqueDouble', 'floral', 'softBloom'],
  ['ផ្កាសូត្រពណ៌ផ្កាឈូក', 'Blush Silk Petals', 'floral', ['#61293f','#331220','#14050c'], false, '#ffd699', '#ffa3c4', 'rose', '#ffedf4', 'sakura', 'ovalGold', 'floral', 'goldFlash'],
  ['ផ្កាព្រិលស', 'Snowdrop Pure Love', 'floral', ['#f5faff','#dce9f7','#aec6e0'], true, '#6a89b8', '#99c2ff', 'silver', '#273c5c', 'snow', 'hexagonFloral', 'floral', 'softBloom'],
  ['ផ្កាដាលីយ៉ាមាស', 'Golden Dahlia Warmth', 'floral', ['#633118','#33170a','#140803'], false, '#ffd670', '#ff9f66', 'gold', '#fff2e6', 'goldLeaves', 'diamondLuxe', 'floral', 'goldFlash'],
  ['ផ្កាអាយរីសខៀវ', 'Blue Iris Elegance', 'floral', ['#f0f5ff','#d2e0fa','#9cb5e3'], true, '#b38422', '#7da6f0', 'gold', '#223863', 'sparkles', 'polaroid3d', 'floral', 'softBloom'],
  ['ស្នេហ៍អមតៈផ្កាជ្រុះ', 'Eternal Petal Waltz', 'floral', ['#542136','#290d19','#0f0308'], false, '#f7d27c', '#ff99ba', 'gold', '#ffedf2', 'sakura', 'baroqueDouble', 'kbach', 'goldFlash'],

  // =========================================================================
  // 4. ទំនើបលាយខ្មែរ — MODERN KHMER FUSION (76 - 100)
  // =========================================================================
  ['ស-បៃតងទំនើប', 'Green & White Minimal', 'modern', ['#f7faf7','#e1ede3','#b6cfb9'], true, '#b38422', '#5b8c64', 'gold', '#24402a', 'sparkles', 'splitCard', 'minimal', 'silkWipe'],
  ['ភ្លុកមាសទំនើប', 'Ivory Gold Editorial', 'modern', ['#fcfaf5','#ebe3d3','#c7b99f'], true, '#b5811b', '#e0b860', 'gold', '#45351a', 'sparkles', 'polaroid3d', 'minimal', 'silkWipe'],
  ['សំប៉ាញទំនើបខ្មែរ', 'Champagne Khmer Chic', 'modern', ['#f7f0e6','#e6d5bf','#bda588'], true, '#b07b19', '#f2cf88', 'gold', '#4a3418', 'goldLeaves', 'hexagonFloral', 'kbach', 'softBloom'],
  ['គុជខ្យងសទំនើប', 'Modern Pearl Minimal', 'modern', ['#ffffff','#f0f0f2','#d1d3db'], true, '#a88028', '#c7cdd9', 'gold', '#333640', 'sparkles', 'diamondLuxe', 'minimal', 'crossfade'],
  ['ដីឥដ្ឋមាសទំនើប', 'Terracotta Gold Luxe', 'modern', ['#6e3222','#38170e','#170804'], false, '#f7cf79', '#e88b6b', 'rose', '#ffede6', 'goldLeaves', 'khmerArch', 'minimal', 'goldFlash'],
  ['ក្វាតស៊ីជម្ពូទំនើប', 'Rose Quartz Fusion', 'modern', ['#fff5f7','#f0d8de','#c9a7b0'], true, '#b87e3b', '#e89eb0', 'rose', '#592d38', 'sparkles', 'ovalGold', 'minimal', 'softBloom'],
  ['បៃតងអូលីវមាស', 'Olive & Gold Silk', 'modern', ['#3b4528','#1e2413','#0a0d06'], false, '#f2cc6b', '#b8cc85', 'gold', '#f2f7e6', 'goldLeaves', 'splitCard', 'kbach', 'goldFlash'],
  ['ស៊ីណេម៉ាហ្វីលម៍កក់ក្ដៅ', 'Warm Film Cinema', 'modern', ['#47382b','#241b14','#0d0906'], false, '#f5ce7a', '#e8b98a', 'gold', '#fff2e3', 'sparkles', 'polaroid3d', 'minimal', 'crossfade'],
  ['ខៀវស្មៅសមុទ្រទំនើប', 'Coastal Mist Gold', 'modern', ['#f0f7fa','#d4e6ed','#a2c3d1'], true, '#b58424', '#79b3c9', 'gold', '#1f414f', 'sparkles', 'circleFloral', 'minimal', 'softBloom'],
  ['ប្រផេះមាសប្រណីត', 'Slate & Gold Modern', 'modern', ['#2f3640','#181c24','#090b0f'], false, '#f5cf72', '#a8b5c7', 'gold', '#eef2f7', 'sparkles', 'diamondLuxe', 'artdeco', 'silkWipe'],
  ['ខ្សាច់មាសវាលខ្សាច់', 'Desert Sand & Gold', 'modern', ['#faf2e6','#e6d1b5','#bf9f7a'], true, '#a87018', '#e0a960', 'gold', '#4f3314', 'goldLeaves', 'khmerArch', 'minimal', 'softBloom'],
  ['ម៉ូកាមាសទំនើប', 'Mocha Gold Velvet', 'modern', ['#4d3629','#261912','#0f0906'], false, '#f7d27e', '#d9a784', 'gold', '#fff0e6', 'sparkles', 'baroqueDouble', 'minimal', 'goldFlash'],
  ['សាគូរ៉ាទំនើប', 'Modern Sakura Frame', 'modern', ['#fff7fa','#f5e1e8','#d4b4bf'], true, '#c28529', '#f299b8', 'rose', '#5c2b3c', 'sakura', 'polaroid3d', 'minimal', 'softBloom'],
  ['មេឃពេលព្រឹក', 'Morning Sky Minimal', 'modern', ['#f2f8ff','#d9e8fc','#abc7ed'], true, '#b08224', '#85b3f2', 'gold', '#1f3b66', 'sparkles', 'ovalGold', 'minimal', 'crossfade'],
  ['ស្វាយស៊ីជម្ពូទំនើប', 'Mauve Velvet Fusion', 'modern', ['#593447','#2e1924','#12080d'], false, '#f7d288', '#d99cb8', 'rose', '#ffedf5', 'sakura', 'hexagonFloral', 'minimal', 'softBloom'],
  ['ទឹកដោះគោមាស', 'Cream Latte Khmer', 'modern', ['#fffbf2','#ede0ca','#c7b08d'], true, '#b07817', '#deb26d', 'gold', '#4d3414', 'goldLeaves', 'templeLotus', 'kbach', 'softBloom'],
  ['មរកតទំនើប', 'Modern Emerald Chic', 'modern', ['#134a3e','#08241e','#020d0a'], false, '#f5d47a', '#78d9c0', 'gold', '#e6fff8', 'sparkles', 'splitCard', 'artdeco', 'silkWipe'],
  ['ពន្លឺថ្ងៃមាស', 'Golden Hour Studio', 'modern', ['#75461b','#3b200a','#170b03'], false, '#ffe082', '#ffad5c', 'gold', '#fff5e0', 'goldLeaves', 'circleFloral', 'minimal', 'goldFlash'],
  ['ក្រដាសសិល្បៈខ្មែរ', 'Fine Art Paper Khmer', 'modern', ['#faf6ee','#e8decb','#c4b59b'], true, '#a67418', '#cfa355', 'gold', '#423015', 'sparkles', 'polaroid3d', 'kbach', 'crossfade'],
  ['ខៀវអ័ព្ទទំនើប', 'Dusty Blue Elegance', 'modern', ['#edf3fa','#cfdeed','#9fb7d1'], true, '#b08222', '#7ea3cc', 'gold', '#203752', 'sparkles', 'baroqueDouble', 'minimal', 'softBloom'],
  ['ទឹកក្រូចផ្កាថ្មទំនើប', 'Apricot Silk Modern', 'modern', ['#fff4eb','#f7d9c1','#d6a581'], true, '#b8781d', '#f5a173', 'rose', '#5e3015', 'sakura', 'diamondLuxe', 'minimal', 'softBloom'],
  ['បៃតងស្មៅព្រៃទំនើប', 'Forest Minimal Gold', 'modern', ['#1a3829','#0c1c14','#040a07'], false, '#f2cc6b', '#87bf9e', 'gold', '#e8faef', 'fireflies', 'khmerArch', 'minimal', 'goldFlash'],
  ['ពន្លឺផ្កាយទំនើប', 'Nordic Starlight', 'modern', ['#1f293d','#0f1521','#05070d'], false, '#f2e2b8', '#a3c0e8', 'silver', '#edf4ff', 'snow', 'splitCard', 'minimal', 'crossfade'],
  ['បេះដូងមាសទំនើប', 'Modern Gold Heart', 'modern', ['#fff5f7','#f7dce2','#d6adb7'], true, '#c48622', '#f285a0', 'rose', '#632535', 'hearts', 'heartWreath', 'minimal', 'softBloom'],
  ['មង្គលស្ទូឌីយោពិសេស', 'Mongkol Signature 100', 'modern', ['#12244a','#091329','#030712'], false, '#ffd970', '#fff0b3', 'gold', '#fff6db', 'sparkles', 'templeLotus', 'kbach', 'goldFlash']
];

// 100% Wedding-Focused Style Pools for each Khmer Wedding Ceremony Mode
const OCCASION_STYLE_POOLS = {
  wedding:    [1,2,3,4,5,6,7,8,9,11,12,14,15,17,18,20,21,23,25,100],
  prewedding: [51,52,53,54,55,56,58,59,60,61,63,65,66,68,69,70,71,75,81,99],
  reception:  [26,27,28,29,30,31,32,33,34,35,36,37,38,40,42,43,45,46,48,50],
  engagement: [3,11,16,20,36,51,52,53,54,55,56,60,64,66,77,78,81,91,99,100],
  invitation: [76,77,78,79,80,81,82,84,85,86,88,89,91,92,94,96,97,98,99,100]
};

export function getStylesForOccasion(occasionId) {
  const ids = OCCASION_STYLE_POOLS[occasionId];
  if (!ids) return STYLES_100;
  return ids.map((id) => STYLES_100.find((s) => s.id === id)).filter(Boolean);
}

export const STYLES_100 = RAW_STYLES.map((s, idx) => ({
  id: idx + 1,
  code: String(idx + 1).padStart(2, '0'),
  nameKm: s[0],
  nameEn: s[1],
  category: s[2],
  bg: s[3],
  lightBg: s[4],
  accent: s[5],
  accent2: s[6],
  textPalette: s[7],
  subColor: s[8],
  particles: s[9],
  frame: s[10],
  corner: s[11],
  transition: s[12]
}));

export const FRAME_TYPES = [
  { id: 'circleFloral', km: 'ស៊ុមមូលផ្កាមាស', en: 'Floral Gold Circle', zh: '金花圆形相框' },
  { id: 'hexagonFloral', km: 'ស៊ុមឆកោនផ្កា', en: 'Hexagon Blossom', zh: '六边形花卉框' },
  { id: 'baroqueDouble', km: 'ស៊ុមភ្លោះបារ៉ុក', en: 'Double Baroque', zh: '巴洛克双框' },
  { id: 'polaroid3d', km: 'ស៊ុម Polaroid 3D', en: '3D Gallery Polaroid', zh: '3D 拍立得相框' },
  { id: 'khmerArch', km: 'ខ្លោងទ្វារក្បាច់ខ្មែរ', en: 'Khmer Royal Arch', zh: '高棉皇家拱门' },
  { id: 'templeLotus', km: 'ស៊ុមប្រាសាទផ្កាឈូក', en: 'Temple Lotus Crest', zh: '古寺莲花框' },
  { id: 'ovalGold', km: 'ស៊ុមពងក្រពើមាស', en: 'Royal Oval Gold', zh: '皇家金色椭圆' },
  { id: 'splitCard', km: 'ប្លង់បំបែកទំនើប', en: 'Editorial Split Card', zh: '现代画报卡片' },
  { id: 'diamondLuxe', km: 'ស៊ុមពេជ្រមាស', en: 'Diamond Luxe Frame', zh: '奢华菱形金框' },
  { id: 'heartWreath', km: 'ស៊ុមបេះដូងផ្កា', en: 'Heart Floral Wreath', zh: '花环心形框' },
  // 10 Curated Wedding Frames (11 - 20)
  { id: 'octagonCrown', km: 'ស៊ុមអដ្ឋកោណមកុដមាស', en: 'Royal Wedding Crown', zh: '八角皇冠金框' },
  { id: 'ribbonBanner', km: 'ស៊ុមបូរមាសមង្គល', en: 'Wedding Ribbon Gold', zh: '婚礼金丝带框' },
  { id: 'filmstripCinema', km: 'ស៊ុមហ្វីលម៍ស្នេហ៍', en: 'Love Story Filmstrip', zh: '爱情电影胶片框' },
  { id: 'laurelCrest', km: 'ស៊ុមស្លឹកមាសសិរីមង្គល', en: 'Royal Golden Wreath', zh: '皇家金叶花环框' },
  { id: 'postcardStamp', km: 'ស៊ុមកាតធៀបការ', en: 'Wedding Invitation Card', zh: '婚礼请柬相框' },
  { id: 'archDouble', km: 'ស៊ុមខ្លោងទ្វារភ្លោះ', en: 'Double Khmer Arch', zh: '双高棉拱门框' },
  { id: 'starburstGlow', km: 'ស៊ុមពន្លឺមាសសិរី', en: 'Golden Wedding Aura', zh: '金色光环婚礼框' },
  { id: 'glassModern', km: 'ស៊ុមកញ្ចក់ប្រណីត', en: 'Crystal Glass Luxe', zh: '现代水晶玻璃框' },
  { id: 'petalMandala', km: 'ស៊ុមមណ្ឌលផ្កាឈូក', en: 'Sacred Lotus Mandala', zh: '神圣莲花曼陀罗' },
  { id: 'scrapbookTape', km: 'ស៊ុមអាល់ប៊ុមស្នេហ៍', en: 'Love Album Gold Tape', zh: '金胶带婚礼手账' },
  // 10 Traditional Khmer Royal Wedding Frames (21 - 30)
  { id: 'angkorPrasat', km: 'ស៊ុមប្រាសាទអង្គរមាស', en: 'Angkor Temple Spire', zh: '吴哥金塔相框' },
  { id: 'kbachPhniTes', km: 'ស៊ុមក្បាច់ភ្ញីទេសមាស', en: 'Phni Tes Golden Scroll', zh: '高棉卷草纹金框' },
  { id: 'nagaRoyal', km: 'ស៊ុមនាគមាសរាជវាំង', en: 'Royal Golden Naga', zh: '皇家金娜迦相框' },
  { id: 'apsaraCrown', km: 'ស៊ុមមកុដអប្សរាមាស', en: 'Apsara Golden Crown', zh: '仙女金冠相框' },
  { id: 'rumduolWreath', km: 'ស៊ុមផ្ការំដួលសិរីមង្គល', en: 'Rumduol National Blossom', zh: '隆都花环金框' },
  { id: 'khmerKbachDiamond', km: 'ស៊ុមក្បាច់អង្គរពេជ្រ', en: 'Khmer Diamond Medallion', zh: '高棉菱形纹章框' },
  { id: 'palaceCurtain', km: 'ស៊ុមរោងមង្គលរាជវាំង', en: 'Royal Wedding Pavilion', zh: '皇家婚礼帷幔框' },
  { id: 'bayonLotusArch', km: 'ស៊ុមត្របកឈូកបុរាណ', en: 'Sacred Lotus Pedestal', zh: '古典莲台拱门框' },
  { id: 'goldenSbaiDouble', km: 'ស៊ុមភ្លោះស្បៃមាសខ្មែរ', en: 'Double Khmer Gold Oval', zh: '双高棉金椭圆框' },
  { id: 'hanumanFiligree', km: 'ស៊ុមក្បាច់ចង្វាយមាស', en: 'Khmer Royal Filigree', zh: '高棉皇家雕花框' },
  // 3-Photo Triple Collage Khmer Wedding Frames (31 - 32)
  { id: 'khmerTripleArch', km: 'ស៊ុមរូប ៣ ខ្លោងទ្វារមង្គល', en: 'Triple Khmer Royal Arch', zh: '三图高棉皇家拱门' },
  { id: 'royalTripleMedallion', km: 'ស៊ុមរូប ៣ មេដាយរាជវាំង', en: 'Triple Royal Medallion', zh: '三图皇家金章相框' }
];

export const DOUBLE_FRAME_IDS = ['baroqueDouble', 'archDouble', 'goldenSbaiDouble'];
export const TRIPLE_FRAME_IDS = ['khmerTripleArch', 'royalTripleMedallion'];
export function isDoubleFrame(frameId) {
  return DOUBLE_FRAME_IDS.includes(frameId);
}
export function isTripleFrame(frameId) {
  return TRIPLE_FRAME_IDS.includes(frameId);
}
export function getFrameSlotCount(frameId) {
  if (TRIPLE_FRAME_IDS.includes(frameId)) return 3;
  if (DOUBLE_FRAME_IDS.includes(frameId)) return 2;
  return 1;
}

// All 32 Wedding Frames enabled by default across all 5 Khmer Wedding Ceremony Modes
const ALL_FRAME_IDS = FRAME_TYPES.map((f) => f.id);
export const OCCASION_FRAME_POOLS = {
  wedding:    ALL_FRAME_IDS,
  prewedding: ALL_FRAME_IDS,
  reception:  ALL_FRAME_IDS,
  engagement: ALL_FRAME_IDS,
  invitation: ALL_FRAME_IDS
};

export const KEN_BURNS_MODES = [
  { id: 'auto', km: 'តាមស្ទាយ (Auto)', en: 'Follow Style (Auto)', zh: '跟随风格 (自动)' },
  { id: 'zoomIn', km: '🔍 ពង្រីកចូលយឺតៗ (Zoom In)', en: '🔍 Slow Zoom In', zh: '🔍 缓慢推进放大' },
  { id: 'zoomOut', km: '🔎 បង្រួមចេញយឺតៗ (Zoom Out)', en: '🔎 Slow Zoom Out', zh: '🔎 缓慢拉远缩小' },
  { id: 'panRight', km: '➡️ រំកិលឆ្វេងទៅស្ដាំ (Pan Right)', en: '➡️ Gentle Pan Left → Right', zh: '➡️ 柔和从左向右平移' },
  { id: 'panLeft', km: '⬅️ រំកិលស្ដាំទៅឆ្វេង (Pan Left)', en: '⬅️ Gentle Pan Right → Left', zh: '⬅️ 柔和从右向左平移' },
  { id: 'static', km: '⏸️ នឹងថ្កល់ក្នុងស៊ុម (Static)', en: '⏸️ Static (No Motion)', zh: '⏸️ 静止画面' }
];

export const CEREMONY_QUOTE_PRESETS = [
  { id: 'auto', km: '✨ តាមស្ទាយស្វ័យប្រវត្តិ (Auto Quote)', en: 'Auto Romantic Quote', zh: '自动婚礼祝福语' },
  { id: 'haeChomnuon', km: 'ពិធីហែជំនួន', en: 'Traditional Khmer Wedding Procession', zh: '高棉传统送礼游行' },
  { id: 'katSak', km: 'ពិធីកាត់សក់បង្កក់សិរី', en: 'Royal Hair Cutting Blessing Ceremony', zh: '传统剪发祈福仪式' },
  { id: 'sompeahPteum', km: 'ពិធីសំពះផ្ទឹមចងដៃ', en: 'Sacred Knot-Tying & Pairing Ceremony', zh: '神圣拴线结发大礼' },
  { id: 'bongvilPopil', km: 'ពិធីបង្វិលពពិល', en: 'Sacred Candlelight Blessing Circle', zh: '烛光环绕祈福仪式' },
  { id: 'bachPkaSla', km: 'ពិធីបាចផ្កាស្លា', en: 'Areca Palm Blossom Blessing', zh: '槟榔花撒福仪式' },
  { id: 'ringExchange', km: 'ពិធីបំពាក់ចិញ្ចៀនមង្គល', en: 'Exchange of Wedding Rings', zh: '交换婚礼钻戒仪式' },
  { id: 'sompeahParents', km: 'ពិធីសំពះគ្រូ និងមាតាបិតា', en: 'Gratitude to Parents & Elders', zh: '感恩父母长辈大礼' },
  { id: 'cutCake', km: 'ពិធីកាត់នំមង្គលការ', en: 'Wedding Cake Cutting Celebration', zh: '婚礼切蛋糕庆典' },
  { id: 'toastJoy', km: 'ពិធីលើកកែវជូនពរជ័យ', en: 'Royal Wedding Toast & Celebration', zh: '举杯祝酒庆贺良缘' },
  { id: 'galaNight', km: 'រាត្រីសមោសរជប់លៀង', en: 'Grand Wedding Reception Gala', zh: '盛大喜宴晚会' },
  { id: 'preWeddingMem', km: 'កម្រងរូបភាព Pre-Wedding', en: 'Our Romantic Pre-Wedding Memories', zh: '浪漫婚纱摄影纪念' },
  { id: 'foreverTogether', km: 'រួមសុខ រួមទុក្ខ ជារៀងរហូត', en: 'Together Through Everything Forever', zh: '同甘共苦 • 永结同心' },
  { id: 'growOld', km: 'រស់នៅជាមួយគ្នារហូតដល់ចាស់កោងខ្នង', en: 'Grow Old Together in Eternal Love', zh: '执子之手 • 与子偕老' },
  { id: 'destinedLove', km: 'គូព្រេងមិនព្រាត់ ស្នេហ៍ស្មោះអមតៈ', en: 'Destined Soulmates, Timeless Love', zh: '天作之合 • 挚爱永恒' },
  { id: 'happyFamily', km: 'សុភមង្គលគ្រួសារថ្មី', en: 'A New Chapter of Eternal Happiness', zh: '幸福美满新家庭' }
];

export const PARTICLE_TYPES = [
  { id: 'auto', km: 'តាមស្ទាយ (Auto)', en: 'Auto', zh: '自动' },
  { id: 'sparkles', km: 'ពន្លឺផ្កាយ • Sparkles', en: 'Sparkles', zh: '星光' },
  { id: 'weddingRings', km: '💍 ចិញ្ចៀនមាសហោះ', en: 'Gold Rings', zh: '金戒指' },
  { id: 'goldHearts', km: '💛 បេះដូងមាសភ្លឺ', en: 'Gold Hearts', zh: '金色爱心' },
  { id: 'butterflies', km: '🦋 មេអំបៅមាសហោះ', en: 'Butterflies', zh: '金蝶飞舞' },
  { id: 'lotusFloat', km: '🪷 ផ្កាឈូកមាសហោះ', en: 'Khmer Lotus', zh: '金莲飘浮' },
  { id: 'doves', km: '🕊️ ព្រាបសហោះ', en: 'White Doves', zh: '和平白鸽' },
  { id: 'diamonds', km: '💎 ពេជ្រភ្លឺចិញ្ចាច', en: 'Diamonds', zh: '闪耀钻石' },
  { id: 'sakura', km: '🌸 ផ្កាសាគូរ៉ាជ្រុះ', en: 'Sakura', zh: '樱花' },
  { id: 'goldLeaves', km: '🍂 ស្លឹកមាសធ្លាក់', en: 'Gold Leaves', zh: '金叶' },
  { id: 'rosePetals', km: '🌹 ផ្កាកុលាបជ្រុះ', en: 'Roses', zh: '玫瑰' },
  { id: 'lanterns', km: '🏮 ភ្លើងគោមរាត្រីមង្គល', en: 'Wedding Lanterns', zh: '婚礼天灯' },
  { id: 'confetti', km: '✨ ក្រដាសមាសមង្គលការ', en: 'Wedding Confetti', zh: '婚礼彩箔' },
  { id: 'fireflies', km: '✨ អំពិលអំពែក', en: 'Fireflies', zh: '萤火' },
  { id: 'snow', km: '❄️ ព្រិលធ្លាក់', en: 'Snow', zh: '飘雪' },
  { id: 'hearts', km: '💗 បេះដូងស៊ីជម្ពូ', en: 'Pink Hearts', zh: '粉色爱心' },
  { id: 'none', km: 'គ្មាន Effect', en: 'None', zh: '无' }
];

export const FLOATING_PROPS = [
  { id: 'none', km: 'គ្មាន (តាមស្ទាយ)', en: 'None (Follow Style)', zh: '无 (跟随风格)' },
  { id: 'weddingRings', km: '💍 ចិញ្ចៀនមង្គលការហោះ', en: '💍 Floating Wedding Rings', zh: '💍 漂浮婚戒' },
  { id: 'butterflies', km: '🦋 មេអំបៅមាសហោះ', en: '🦋 Golden Butterflies', zh: '🦋 金蝶飞舞' },
  { id: 'goldHearts', km: '💛 បេះដូងមាសភ្លឺហោះ', en: '💛 Glowing Gold Hearts', zh: '💛 闪耀金心' },
  { id: 'lotusFloat', km: '🪷 ផ្កាឈូកខ្មែរហោះ', en: '🪷 Floating Khmer Lotus', zh: '🪷 高棉莲花' },
  { id: 'doves', km: '🕊️ ព្រាបសហោះ', en: '🕊️ Flying White Doves', zh: '🕊️ 飞翔白鸽' },
  { id: 'diamonds', km: '💎 ពេជ្រភ្លឺហោះ', en: '💎 Sparkling Diamonds', zh: '💎 闪耀钻石' }
];

// 20 Curated Khmer Wedding Transitions (plus Auto / Cycle 20 / None)
export const TRANSITION_TYPES = [
  { id: 'auto', group: 'auto', icon: '🎯', lucide: 'wand-sparkles', km: 'តាមស្ទាយ (Auto)', en: 'Match Project Style (Auto)', zh: '跟随风格 (自动)' },
  { id: 'cycle20', group: 'auto', icon: '🎲', lucide: 'repeat', km: 'ឆ្លាស់គ្នា ២០ ម៉ូដ (Auto-Cycle)', en: 'Auto-Cycle All Presets', zh: '20种特效自动轮换' },
  { id: 'goldFlash', group: 'cinematic', icon: '✨', lucide: 'sun', km: '១. ពន្លឺមាសរះ', en: 'Golden Light Leak', zh: '1. 金色光晕闪耀' },
  { id: 'softBloom', group: 'cinematic', icon: '🤍', lucide: 'flower-2', km: '២. ពន្លឺសទន់រ៉ូមែនទិក', en: 'Soft Ivory Bloom', zh: '2. 柔和白光绽放' },
  { id: 'silkWipe', group: 'royal', icon: '🎗️', lucide: 'ribbon', km: '៣. ស្បៃសូត្រមាសអូសកាត់', en: 'Golden Silk Wipe', zh: '3. 金丝绸缎划过' },
  { id: 'crossfade', group: 'cinematic', icon: '🌙', lucide: 'moon', km: '៤. រលាយងងឹតស៊ីណេម៉ា', en: 'Cinematic Dark Dissolve', zh: '4. 电影暗场叠化' },
  { id: 'roseBloom', group: 'romantic', icon: '🌸', lucide: 'flower-2', km: '៥. ពន្លឺផ្កាឈូកស៊ីជម្ពូ', en: 'Rose Glow', zh: '5. 粉红玫瑰光晕' },
  { id: 'curtainOpen', group: 'royal', icon: '🎭', lucide: 'drama', km: '៦. បើកវាំងននមាស', en: 'Royal Gold Curtain', zh: '6. 皇家金色幕布' },
  { id: 'curtainClose', group: 'royal', icon: '🏛️', lucide: 'landmark', km: '៧. បិទ-បើកវាំងននរាជវាំង', en: 'Palace Curtain Reveal', zh: '7. 宫殿对开帷幕' },
  { id: 'heartIris', group: 'romantic', icon: '💖', lucide: 'heart', km: '៨. បើករាងបេះដូងស្នេហ៍', en: 'Romantic Heart Iris', zh: '8. 浪漫心形光圈' },
  { id: 'circleIris', group: 'royal', icon: '⭕', lucide: 'circle', km: '៩. បើករង្វង់ពន្លឺមាស', en: 'Golden Circle Reveal', zh: '9. 金色圆形光圈' },
  { id: 'diamondIris', group: 'royal', icon: '💎', lucide: 'gem', km: '១០. បើករាងពេជ្រភ្លឺ', en: 'Diamond Iris', zh: '10. 璀璨菱形转场' },
  { id: 'sunburst', group: 'royal', icon: '☀️', lucide: 'sunrise', km: '១១. កាំរស្មីពន្លឺមាស', en: 'Golden Sunburst', zh: '11. 金色太阳光芒' },
  { id: 'petalSweep', group: 'romantic', icon: '🌺', lucide: 'flower', km: '១២. ភ្លៀងផ្កាសាគូរ៉ាបក់កាត់', en: 'Sakura Petal Sweep', zh: '12. 樱花花瓣飘过' },
  { id: 'sparkleBurst', group: 'romantic', icon: '⭐', lucide: 'star', km: '១៣. ផ្កាយមាសផ្ទុះភ្លឺ', en: 'Starlight Sparkle Burst', zh: '13. 星光闪烁爆发' },
  { id: 'bokehWash', group: 'cinematic', icon: '🫧', lucide: 'sparkles', km: '១៤. ពន្លឺ Bokeh រលាយ', en: 'Dreamy Bokeh', zh: '14. 梦幻光斑过渡' },
  { id: 'filmBurn', group: 'cinematic', icon: '🎞️', lucide: 'film', km: '១៥. ពន្លឺហ្វីលម៍កក់ក្ដៅ', en: 'Warm Film Burn', zh: '15. 复古胶片灼烧' },
  { id: 'verticalVeil', group: 'romantic', icon: '👰', lucide: 'wind', km: '១៦. ស្បៃកូនក្រមុំធ្លាក់', en: 'Bridal Veil Reveal', zh: '16. 新娘头纱垂落' },
  { id: 'radialSpin', group: 'royal', icon: '🌀', lucide: 'orbit', km: '១៧. រង្វង់ពន្លឺវិលមាស', en: 'Golden Swirl Glow', zh: '17. 金色流光旋转' },
  { id: 'shimmerBlinds', group: 'royal', icon: '🪟', lucide: 'panels-top-left', km: '១៨. វាំងននពន្លឺមាសឆ្លាស់', en: 'Golden Shimmer Blinds', zh: '18. 金色百叶流光' },
  { id: 'lotusReveal', group: 'khmer', icon: '🪷', lucide: 'flower-2', km: '១៩. ផ្កាឈូកខ្មែររីកបើក', en: 'Khmer Lotus Reveal', zh: '19. 高棉莲花绽放' },
  { id: 'pageTurn', group: 'khmer', icon: '📖', lucide: 'book-open', km: '២០. បើកទំព័រអាល់ប៊ុម', en: 'Wedding Album Page Turn', zh: '20. 婚礼相册翻页' },
  { id: 'none', group: 'auto', icon: '⛔', lucide: 'minus-circle', km: 'គ្មាន Transition (កាត់ត្រង់)', en: 'None (Cut)', zh: '无转场 (直接切换)' }
];

export const WEDDING_TRANSITION_IDS = TRANSITION_TYPES
  .map((t) => t.id)
  .filter((id) => id !== 'auto' && id !== 'cycle20' && id !== 'none');

export const FONT_PRESETS = [
  { id: 'royal', km: 'រាជវាំង • Muol', en: 'Royal • Khmer Muol', zh: '皇家体 • Muol', titleFont: '"KhmerMuol", "Khmer OS Muol", "Microsoft YaHei", "PingFang SC", serif', bodyFont: '"KhmerBattambang", "Khmer OS Battambang", "Microsoft YaHei", "PingFang SC", sans-serif', enFont: 'Georgia, "Microsoft YaHei", serif' },
  { id: 'pali', km: 'ប្រពៃណី • MuolPali', en: 'Heritage • MuolPali', zh: '传统体 • MuolPali', titleFont: '"KhmerMuolPali", "Khmer OS Muol Pali", "Microsoft YaHei", "PingFang SC", serif', bodyFont: '"KhmerSiemreap", "Khmer OS Siemreap", "Microsoft YaHei", "PingFang SC", sans-serif', enFont: 'Palatino Linotype, Georgia, serif' },
  { id: 'modern', km: 'ទំនើប • Battambang', en: 'Modern • Battambang', zh: '现代体 • Battambang', titleFont: '"KhmerBattambang", "Khmer OS Battambang", "Segoe UI", "Microsoft YaHei", sans-serif', bodyFont: '"KhmerSiemreap", "Khmer OS Siemreap", "Segoe UI", "Microsoft YaHei", sans-serif', enFont: '"Segoe UI", "PingFang SC", system-ui, sans-serif' },
  { id: 'classic', km: 'បុរាណ • Bokor', en: 'Classic • Bokor', zh: '古典体 • Bokor', titleFont: '"KhmerBokor", "Khmer OS Bokor", "SimSun", serif', bodyFont: '"KhmerBattambang", "Khmer OS Battambang", "Microsoft YaHei", sans-serif', enFont: 'Garamond, Georgia, serif' }
];

export const ROMANTIC_QUOTES = [
  { km: 'រួមសុខ រួមទុក្ខ', en: 'Together Through Everything', zh: '同甘共苦 • 相伴一生' },
  { km: 'រស់នៅជាមួយគ្នារហូតដល់ចាស់', en: 'Grow Old Together', zh: '执子之手 • 与子偕老' },
  { km: 'ថ្ងៃនេះ និងជារៀងរហូត', en: 'Today and Forever', zh: '今生今世 • 永结同心' },
  { km: 'ស្នេហាពិតគ្មានថ្ងៃប្រែប្រួល', en: 'True Love Never Fades', zh: '真爱永恒 • 永不褪色' },
  { km: 'កាន់ដៃគ្នាឆ្ពោះទៅអនាគត', en: 'Hand in Hand Into Forever', zh: '携手共赴美好未来' },
  { km: 'បេះដូងពីរ រួមជាមួយគ្នា', en: 'Two Hearts Beating As One', zh: '两颗心 • 融为一体' },
  { km: 'កម្រងអនុស្សាវរីយ៍ស្នេហ៍អមតៈ', en: 'Our Timeless Love Story', zh: '我们永恒的爱情故事' },
  { km: 'អ្នកគឺជាសុភមង្គលរបស់ខ្ញុំ', en: 'You Are My Forever Happiness', zh: '你是我永远的幸福' }
];

export const CORNER_STYLES = [
  { id: 'auto', km: 'តាមស្ទាយ (Auto)', en: 'Match Project Style (Auto)', zh: '跟随风格 (自动)' },
  { id: 'none', km: 'គ្មាន (No Ornament)', en: 'None (No Ornament)', zh: '无四角花纹' },
  { id: 'kbach', km: '01 · ក្បាច់ខ្មែរមាស', en: '01 · Khmer Kbach', zh: '01 · 高棉传统金纹' },
  { id: 'kbachDouble', km: '02 · ក្បាច់ភ្លោះប្រណីត', en: '02 · Royal Double Kbach', zh: '02 · 皇家双层金纹' },
  { id: 'lotusCorner', km: '03 · ផ្កាឈូកខ្មែរ', en: '03 · Khmer Lotus', zh: '03 · 高棉金莲' },
  { id: 'artdeco', km: '04 · អាតដេកូ (Art Deco Luxe)', en: '04 · Art Deco Luxe', zh: '04 · 奢华装饰艺术' },
  { id: 'diamondLux', km: '05 · ពេជ្រភ្លឺចែងចាំង', en: '05 · Diamond Ornament', zh: '05 · 璀璨钻石' },
  { id: 'floral', km: '06 · ផ្ការីកទន់ភ្លន់', en: '06 · Floral Blossom', zh: '06 · 浪漫花卉' },
  { id: 'vineScroll', km: '07 · វល្លិ៍ផ្កាមាស', en: '07 · Golden Vine Scroll', zh: '07 · 金叶藤蔓' },
  { id: 'heartCorner', km: '08 · បេះដូងមាស', en: '08 · Golden Heart', zh: '08 · 浪漫爱心' },
  { id: 'laceFiligree', km: '09 · កន្សែងជ្រុងប្រណីត', en: '09 · Royal Lace Filigree', zh: '09 · 皇家蕾丝花边' },
  { id: 'chineseKnot', km: '10 · ក្បាច់ចិនបុរាណ', en: '10 · Chinese Lattice', zh: '10 · 古典中式回纹' },
  { id: 'starburst', km: '11 · ផ្កាយមាសរះ', en: '11 · Golden Starburst', zh: '11 · 金色星芒' },
  { id: 'ribbonBow', km: '12 · បូមាសប្រណីត', en: '12 · Golden Ribbon', zh: '12 · 金色蝴蝶结' },
  { id: 'royalArch', km: '13 · កោងរាជវាំង', en: '13 · Royal Ornamental Arch', zh: '13 · 皇家圆拱' },
  { id: 'minimal', km: '14 · ស្តើងទំនើប (Minimalist)', en: '14 · Minimalist', zh: '14 · 现代极简细线' }
];
