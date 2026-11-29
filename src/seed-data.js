// FreshTrack reference data: grocery catalogue + recipe library
// Nutrition values are approximate per 100 g (or 100 ml): [kcal, protein, carbs, fat, sugar]

const CATEGORIES = {
  veg: { label: 'Vegetables', emoji: '🥬' },
  fruit: { label: 'Fruits', emoji: '🍌' },
  meat: { label: 'Meat & Poultry', emoji: '🍗' },
  seafood: { label: 'Seafood', emoji: '🐟' },
  dairy: { label: 'Dairy & Eggs', emoji: '🥚' },
  grains: { label: 'Grains & Bread', emoji: '🍞' },
  legumes: { label: 'Tofu & Legumes', emoji: '🫘' },
  pantry: { label: 'Pantry', emoji: '🥫' },
  other: { label: 'Others', emoji: '🧺' },
};

// k: key, n: name, c: category, u: unit, d: typical shelf life (days), p: price RM per unit,
// g: grams per unit, nu: nutrition per 100g, a: aliases used to auto-detect custom names
const CATALOG = [
  { k: 'chicken', n: 'Chicken (Ayam)', c: 'meat', u: 'pack', d: 2, p: 12, g: 500, nu: [215, 25, 0, 12, 0], a: ['chicken', 'ayam'] },
  { k: 'beef', n: 'Beef (Daging)', c: 'meat', u: 'pack', d: 3, p: 25, g: 500, nu: [250, 26, 0, 15, 0], a: ['beef', 'daging lembu', 'daging'] },
  { k: 'minced_meat', n: 'Minced meat', c: 'meat', u: 'pack', d: 2, p: 14, g: 500, nu: [254, 17, 0, 20, 0], a: ['minced', 'mince', 'daging kisar'] },
  { k: 'fish', n: 'Ikan kembung (Mackerel)', c: 'seafood', u: 'pack', d: 2, p: 10, g: 500, nu: [205, 19, 0, 14, 0], a: ['ikan', 'fish', 'kembung', 'mackerel'] },
  { k: 'prawns', n: 'Prawns (Udang)', c: 'seafood', u: 'pack', d: 2, p: 18, g: 400, nu: [99, 24, 0.2, 0.3, 0], a: ['prawn', 'udang', 'shrimp'] },
  { k: 'eggs', n: 'Eggs (Telur)', c: 'dairy', u: 'pcs', d: 21, p: 0.45, g: 55, nu: [143, 13, 1, 10, 0.4], a: ['egg', 'telur'] },
  { k: 'milk', n: 'Fresh milk', c: 'dairy', u: 'bottle', d: 7, p: 7.5, g: 1000, nu: [61, 3.2, 4.8, 3.3, 5], a: ['milk', 'susu'] },
  { k: 'yogurt', n: 'Yogurt', c: 'dairy', u: 'cup', d: 10, p: 2.5, g: 130, nu: [61, 3.5, 4.7, 3.3, 4.7], a: ['yogurt', 'yoghurt', 'dadih'] },
  { k: 'cheese', n: 'Cheese slices', c: 'dairy', u: 'pack', d: 21, p: 9, g: 200, nu: [400, 22, 2, 33, 1], a: ['cheese', 'keju'] },
  { k: 'butter', n: 'Butter', c: 'dairy', u: 'block', d: 30, p: 9, g: 227, nu: [717, 1, 0, 81, 0], a: ['butter', 'mentega'] },
  { k: 'tofu', n: 'Tofu (Tauhu)', c: 'legumes', u: 'block', d: 4, p: 1.5, g: 150, nu: [76, 8, 2, 4.8, 0.6], a: ['tofu', 'tauhu', 'taukua'] },
  { k: 'tempeh', n: 'Tempeh', c: 'legumes', u: 'pack', d: 4, p: 2.5, g: 200, nu: [192, 20, 8, 11, 0], a: ['tempeh', 'tempe'] },
  { k: 'spinach', n: 'Spinach (Bayam)', c: 'veg', u: 'bunch', d: 3, p: 2.5, g: 250, nu: [23, 2.9, 3.6, 0.4, 0.4], a: ['spinach', 'bayam'] },
  { k: 'kangkung', n: 'Kangkung', c: 'veg', u: 'bunch', d: 2, p: 2, g: 250, nu: [19, 2.6, 3.1, 0.2, 0], a: ['kangkung', 'water spinach'] },
  { k: 'sawi', n: 'Sawi (Choy sum)', c: 'veg', u: 'bunch', d: 4, p: 2.5, g: 300, nu: [20, 2, 3, 0.3, 1], a: ['sawi', 'choy sum', 'mustard green'] },
  { k: 'cabbage', n: 'Cabbage (Kubis)', c: 'veg', u: 'pcs', d: 14, p: 3.5, g: 900, nu: [25, 1.3, 5.8, 0.1, 3.2], a: ['cabbage', 'kubis'] },
  { k: 'broccoli', n: 'Broccoli', c: 'veg', u: 'head', d: 5, p: 5, g: 400, nu: [34, 2.8, 7, 0.4, 1.7], a: ['broccoli', 'brokoli'] },
  { k: 'carrot', n: 'Carrot (Lobak merah)', c: 'veg', u: 'pcs', d: 21, p: 0.6, g: 120, nu: [41, 0.9, 10, 0.2, 4.7], a: ['carrot', 'lobak merah'] },
  { k: 'tomato', n: 'Tomato', c: 'veg', u: 'pcs', d: 7, p: 0.5, g: 120, nu: [18, 0.9, 3.9, 0.2, 2.6], a: ['tomato', 'tomato'] },
  { k: 'onion', n: 'Onion (Bawang)', c: 'veg', u: 'pcs', d: 30, p: 0.4, g: 110, nu: [40, 1.1, 9.3, 0.1, 4.2], a: ['onion', 'bawang', 'shallot'] },
  { k: 'garlic', n: 'Garlic (Bawang putih)', c: 'veg', u: 'bulb', d: 60, p: 0.8, g: 40, nu: [149, 6.4, 33, 0.5, 1], a: ['garlic', 'bawang putih'] },
  { k: 'potato', n: 'Potato (Kentang)', c: 'veg', u: 'pcs', d: 30, p: 0.6, g: 170, nu: [77, 2, 17, 0.1, 0.8], a: ['potato', 'kentang'] },
  { k: 'sweet_potato', n: 'Sweet potato (Keledek)', c: 'veg', u: 'pcs', d: 21, p: 1, g: 200, nu: [86, 1.6, 20, 0.1, 4.2], a: ['sweet potato', 'keledek'] },
  { k: 'cucumber', n: 'Cucumber (Timun)', c: 'veg', u: 'pcs', d: 7, p: 1, g: 300, nu: [15, 0.7, 3.6, 0.1, 1.7], a: ['cucumber', 'timun'] },
  { k: 'long_beans', n: 'Long beans (Kacang panjang)', c: 'veg', u: 'bunch', d: 5, p: 2.5, g: 250, nu: [47, 2.8, 8.4, 0.4, 0], a: ['long bean', 'kacang panjang'] },
  { k: 'bean_sprouts', n: 'Bean sprouts (Taugeh)', c: 'veg', u: 'pack', d: 2, p: 1.5, g: 250, nu: [30, 3, 6, 0.2, 4], a: ['bean sprout', 'taugeh', 'tauge'] },
  { k: 'chili', n: 'Chili (Cili)', c: 'veg', u: 'pack', d: 10, p: 2, g: 100, nu: [40, 1.9, 8.8, 0.4, 5.3], a: ['chili', 'chilli', 'cili'] },
  { k: 'lettuce', n: 'Lettuce', c: 'veg', u: 'head', d: 5, p: 3.5, g: 300, nu: [15, 1.4, 2.9, 0.2, 0.8], a: ['lettuce', 'salad', 'salad leaves'] },
  { k: 'capsicum', n: 'Capsicum', c: 'veg', u: 'pcs', d: 7, p: 2, g: 150, nu: [26, 1, 6, 0.3, 4.2], a: ['capsicum', 'bell pepper'] },
  { k: 'mushroom', n: 'Mushroom (Cendawan)', c: 'veg', u: 'pack', d: 4, p: 4, g: 200, nu: [22, 3.1, 3.3, 0.3, 2], a: ['mushroom', 'cendawan'] },
  { k: 'corn', n: 'Sweet corn (Jagung)', c: 'veg', u: 'pcs', d: 4, p: 1.5, g: 200, nu: [86, 3.2, 19, 1.2, 6.3], a: ['corn', 'jagung'] },
  { k: 'lime', n: 'Lime (Limau nipis)', c: 'fruit', u: 'pcs', d: 14, p: 0.3, g: 60, nu: [30, 0.7, 10.5, 0.2, 1.7], a: ['lime', 'limau'] },
  { k: 'banana', n: 'Banana (Pisang)', c: 'fruit', u: 'pcs', d: 5, p: 0.5, g: 118, nu: [89, 1.1, 23, 0.3, 12], a: ['banana', 'pisang'] },
  { k: 'apple', n: 'Apple', c: 'fruit', u: 'pcs', d: 21, p: 1.5, g: 180, nu: [52, 0.3, 14, 0.2, 10], a: ['apple', 'epal'] },
  { k: 'papaya', n: 'Papaya (Betik)', c: 'fruit', u: 'pcs', d: 5, p: 6, g: 1000, nu: [43, 0.5, 11, 0.3, 7.8], a: ['papaya', 'betik'] },
  { k: 'orange', n: 'Orange', c: 'fruit', u: 'pcs', d: 14, p: 1.2, g: 150, nu: [47, 0.9, 12, 0.1, 9.4], a: ['orange', 'oren'] },
  { k: 'mango', n: 'Mango', c: 'fruit', u: 'pcs', d: 5, p: 3, g: 300, nu: [60, 0.8, 15, 0.4, 14], a: ['mango', 'mangga'] },
  { k: 'rice', n: 'Rice (Beras)', c: 'grains', u: 'kg', d: 365, p: 3.5, g: 1000, nu: [130, 2.7, 28, 0.3, 0.1], a: ['rice', 'beras', 'nasi'] },
  { k: 'bread', n: 'Bread (Roti)', c: 'grains', u: 'loaf', d: 5, p: 4.5, g: 400, nu: [265, 9, 49, 3.2, 5], a: ['bread', 'roti'] },
  { k: 'noodles', n: 'Yellow noodles (Mee)', c: 'grains', u: 'pack', d: 4, p: 2.5, g: 500, nu: [280, 8, 52, 4, 1], a: ['noodle', 'mee', 'mi '] },
  { k: 'oats', n: 'Rolled oats', c: 'grains', u: 'pack', d: 180, p: 9, g: 500, nu: [389, 17, 66, 7, 1], a: ['oat'] },
  { k: 'tortilla', n: 'Tortilla wraps', c: 'grains', u: 'pack', d: 14, p: 7, g: 360, nu: [310, 8, 52, 8, 3], a: ['tortilla', 'wrap'] },
  { k: 'santan', n: 'Coconut milk (Santan)', c: 'pantry', u: 'pack', d: 3, p: 3, g: 200, nu: [230, 2.3, 6, 24, 3.3], a: ['santan', 'coconut milk'] },
  { k: 'sardines', n: 'Canned sardines', c: 'pantry', u: 'can', d: 730, p: 5, g: 425, nu: [185, 18, 3, 11, 1], a: ['sardine', 'sardin'] },
];

// Recipe nutrition is per serving: [kcal, protein, carbs, fat, sugar]
// ing: required catalogue ingredients; pantry: assumed basics (oil, salt, soy sauce...)
const RECIPES = [
  { id: 'r01', n: 'Telur Dadar Sayur', e: '🍳', desc: 'Fluffy Malaysian vegetable omelette, ready in minutes.', t: 15, sv: 2, tags: ['quick', 'vegetarian', 'low_sugar'],
    ing: [['eggs', '3 eggs'], ['spinach', '1 handful'], ['onion', '½ onion'], ['tomato', '1 tomato']], pantry: 'oil, salt, pepper', nu: [210, 14, 6, 14, 3],
    steps: ['Chop the spinach, onion and tomato finely.', 'Beat the eggs with a pinch of salt and pepper, then stir in the vegetables.', 'Heat a little oil in a pan and pour in the mixture.', 'Cook 2–3 minutes per side until golden. Slice and serve.'] },
  { id: 'r02', n: 'Nasi Goreng Kampung', e: '🍛', desc: 'Village-style fried rice with kangkung and egg.', t: 25, sv: 2, tags: ['quick'],
    ing: [['rice', '2 cups cooked'], ['eggs', '2 eggs'], ['kangkung', '1 handful'], ['chili', '3 chilies'], ['garlic', '3 cloves']], pantry: 'oil, soy sauce, anchovies (optional)', nu: [480, 16, 62, 18, 3],
    steps: ['Pound the garlic and chili into a paste.', 'Fry the paste in oil until fragrant, then push aside and scramble the eggs.', 'Add the cooked rice and toss on high heat.', 'Add kangkung and soy sauce, stir-fry 2 minutes until wilted.'] },
  { id: 'r03', n: 'Ayam Masak Kicap', e: '🍗', desc: 'Sweet-savoury soy sauce chicken with potatoes. Great for meal prep.', t: 40, sv: 4, tags: ['high_protein', 'meal_prep'],
    ing: [['chicken', '500 g'], ['potato', '2 potatoes'], ['onion', '1 onion'], ['garlic', '4 cloves'], ['chili', '2 chilies']], pantry: 'oil, sweet soy sauce, cinnamon, star anise', nu: [390, 30, 22, 19, 7],
    steps: ['Cut the chicken and potatoes into chunks; slice onion, garlic and chili.', 'Pan-fry the potatoes until lightly golden, set aside.', 'Sauté garlic, onion and spices, add chicken and brown it.', 'Add soy sauce, ½ cup water and potatoes. Simmer 20 minutes until thick.'] },
  { id: 'r04', n: 'Kangkung Goreng Bawang Putih', e: '🥬', desc: 'Garlicky stir-fried water spinach.', t: 10, sv: 2, tags: ['quick', 'vegetarian', 'low_sugar', 'low_cal'],
    ing: [['kangkung', '1 bunch'], ['garlic', '4 cloves'], ['chili', '1 chili']], pantry: 'oil, oyster/soy sauce', nu: [90, 3, 7, 6, 2],
    steps: ['Wash kangkung and cut into 5 cm lengths.', 'Fry minced garlic and sliced chili in oil until fragrant.', 'Add kangkung and sauce, stir-fry on high heat for 1–2 minutes.'] },
  { id: 'r05', n: 'Tauhu Sumbat Taugeh', e: '🧈', desc: 'Crispy tofu stuffed with bean sprouts and cucumber.', t: 20, sv: 2, tags: ['vegetarian', 'high_protein'],
    ing: [['tofu', '2 blocks'], ['bean_sprouts', '1 cup'], ['cucumber', '½ cucumber'], ['chili', '2 chilies']], pantry: 'oil, sweet chili sauce', nu: [260, 15, 14, 16, 6],
    steps: ['Pat tofu dry and fry until golden on all sides.', 'Blanch bean sprouts for 30 seconds; julienne the cucumber.', 'Slit each tofu block and stuff with sprouts and cucumber.', 'Serve with chili sauce.'] },
  { id: 'r06', n: 'Healthy Chicken Rice Bowl', e: '🍚', desc: 'Lean poached chicken with rice and fresh salad.', t: 35, sv: 2, tags: ['high_protein', 'meal_prep'],
    ing: [['chicken', '300 g'], ['rice', '1 cup'], ['cucumber', '½ cucumber'], ['tomato', '1 tomato'], ['garlic', '3 cloves']], pantry: 'ginger, salt, soy sauce', nu: [520, 38, 58, 12, 4],
    steps: ['Poach chicken with ginger and garlic for 15–18 minutes, keep the stock.', 'Cook the rice with some of the chicken stock.', 'Slice chicken, cucumber and tomato.', 'Assemble bowls and drizzle with light soy sauce.'] },
  { id: 'r07', n: 'Bubur Ayam', e: '🥣', desc: 'Comforting chicken porridge with carrot.', t: 45, sv: 4, tags: ['meal_prep', 'low_sugar'],
    ing: [['rice', '1 cup'], ['chicken', '250 g'], ['carrot', '1 carrot'], ['garlic', '3 cloves']], pantry: 'ginger, salt, fried shallots', nu: [330, 20, 45, 6, 2],
    steps: ['Rinse rice and boil with 8 cups water, ginger and garlic.', 'Add chicken and diced carrot; simmer 30 minutes stirring often.', 'Shred chicken back into the porridge and season.', 'Top with fried shallots.'] },
  { id: 'r08', n: 'Sup Sayur Campur', e: '🍲', desc: 'Light mixed vegetable soup to clear the fridge.', t: 30, sv: 4, tags: ['vegetarian', 'meal_prep', 'low_cal'],
    ing: [['carrot', '2 carrots'], ['cabbage', '¼ cabbage'], ['potato', '2 potatoes'], ['tomato', '2 tomatoes'], ['onion', '1 onion']], pantry: 'salt, pepper, stock cube', nu: [120, 3, 24, 1, 8],
    steps: ['Dice all the vegetables into bite-size pieces.', 'Sauté onion, then add potato and carrot with 6 cups water.', 'Simmer 15 minutes, add cabbage and tomato.', 'Cook 5 more minutes and season.'] },
  { id: 'r09', n: 'Ikan Kembung Bakar & Ulam', e: '🐟', desc: 'Grilled mackerel with fresh cucumber and lime.', t: 25, sv: 2, tags: ['high_protein', 'low_sugar'],
    ing: [['fish', '2 fish'], ['cucumber', '1 cucumber'], ['lime', '2 limes'], ['chili', '3 chilies']], pantry: 'turmeric, salt', nu: [320, 28, 4, 21, 2],
    steps: ['Clean the fish, rub with turmeric and salt.', 'Grill or pan-fry 5–6 minutes per side.', 'Slice cucumber; mix chili with lime juice for dipping.', 'Serve with rice and ulam.'] },
  { id: 'r10', n: 'Sambal Udang', e: '🦐', desc: 'Spicy prawn sambal with tomato.', t: 25, sv: 3, tags: ['high_protein'],
    ing: [['prawns', '400 g'], ['chili', '8 dried/fresh chilies'], ['onion', '2 onions'], ['tomato', '1 tomato']], pantry: 'oil, tamarind, sugar, salt', nu: [230, 24, 10, 10, 6],
    steps: ['Blend chili and onion into a paste.', 'Fry paste in oil on low heat until oil separates (10 min).', 'Add tomato, tamarind and seasoning.', 'Add prawns and cook 3–4 minutes until pink.'] },
  { id: 'r11', n: 'Beef & Broccoli Stir-fry', e: '🥩', desc: 'High-protein beef with crunchy broccoli.', t: 25, sv: 3, tags: ['high_protein', 'low_sugar'],
    ing: [['beef', '350 g'], ['broccoli', '1 head'], ['garlic', '3 cloves'], ['onion', '1 onion']], pantry: 'oyster sauce, soy sauce, cornflour', nu: [340, 30, 12, 19, 4],
    steps: ['Slice beef thinly and marinate with soy sauce and cornflour.', 'Blanch broccoli florets for 1 minute.', 'Sear beef on high heat, remove.', 'Fry garlic and onion, return beef and broccoli with oyster sauce.'] },
  { id: 'r12', n: 'Kari Telur Kentang', e: '🍛', desc: 'Egg and potato curry in creamy santan.', t: 35, sv: 4, tags: ['vegetarian'],
    ing: [['eggs', '6 eggs'], ['potato', '3 potatoes'], ['santan', '1 pack'], ['onion', '1 onion'], ['tomato', '1 tomato']], pantry: 'curry powder, oil, salt', nu: [360, 12, 26, 23, 5],
    steps: ['Hard-boil and peel the eggs; cube the potatoes.', 'Fry onion and curry paste until fragrant.', 'Add potatoes, tomato and 2 cups water; simmer 15 minutes.', 'Add santan and eggs, simmer 5 minutes more.'] },
  { id: 'r13', n: 'Tomato Egg Stir-fry', e: '🍅', desc: 'Classic silky tomato and egg.', t: 15, sv: 2, tags: ['quick', 'vegetarian', 'low_sugar'],
    ing: [['tomato', '3 tomatoes'], ['eggs', '4 eggs'], ['onion', '½ onion']], pantry: 'oil, sugar, salt', nu: [220, 13, 9, 15, 5],
    steps: ['Cut tomatoes into wedges; beat the eggs.', 'Softly scramble eggs and set aside.', 'Fry onion and tomatoes until saucy.', 'Return eggs, season and toss.'] },
  { id: 'r14', n: 'Banana Oat Pancakes', e: '🥞', desc: 'Flourless pancakes that rescue ripe bananas.', t: 20, sv: 2, tags: ['vegetarian'],
    ing: [['banana', '2 ripe bananas'], ['oats', '1 cup'], ['eggs', '2 eggs'], ['milk', '½ cup']], pantry: 'baking powder, cinnamon', nu: [330, 14, 48, 9, 14],
    steps: ['Blend all ingredients into a smooth batter.', 'Rest for 5 minutes.', 'Cook small pancakes on a lightly oiled pan, 2 minutes per side.'] },
  { id: 'r15', n: 'Overnight Oats', e: '🥛', desc: 'Prep tonight, grab-and-go breakfast tomorrow.', t: 5, sv: 1, tags: ['quick', 'vegetarian', 'meal_prep'],
    ing: [['oats', '½ cup'], ['milk', '½ cup'], ['yogurt', '1 cup'], ['apple', '1 apple']], pantry: 'honey, chia seeds (optional)', nu: [360, 15, 55, 8, 17],
    steps: ['Mix oats, milk and yogurt in a jar.', 'Top with diced apple.', 'Refrigerate overnight and enjoy cold.'] },
  { id: 'r16', n: 'Tropical Yogurt Bowl', e: '🥭', desc: 'Papaya, mango and banana over cool yogurt.', t: 5, sv: 2, tags: ['quick', 'vegetarian'],
    ing: [['yogurt', '2 cups'], ['papaya', '¼ papaya'], ['mango', '1 mango'], ['banana', '1 banana']], pantry: 'granola (optional)', nu: [210, 6, 44, 3, 33],
    steps: ['Cube the papaya and mango; slice the banana.', 'Spoon yogurt into bowls.', 'Top with fruit and granola.'] },
  { id: 'r17', n: 'Chicken Salad Wrap', e: '🌯', desc: 'Protein-packed lunch wrap.', t: 20, sv: 2, tags: ['high_protein', 'quick'],
    ing: [['tortilla', '2 wraps'], ['chicken', '250 g'], ['lettuce', '4 leaves'], ['tomato', '1 tomato'], ['cucumber', '½ cucumber']], pantry: 'mayo or yogurt dressing', nu: [420, 32, 40, 14, 5],
    steps: ['Season and pan-grill chicken, then slice.', 'Slice tomato and cucumber.', 'Layer lettuce, vegetables and chicken on the wrap.', 'Add dressing, roll tightly and halve.'] },
  { id: 'r18', n: 'Mee Goreng Mamak', e: '🍜', desc: 'Mamak-style fried noodles with tofu and sawi.', t: 25, sv: 3, tags: [],
    ing: [['noodles', '1 pack'], ['eggs', '2 eggs'], ['tofu', '1 block'], ['sawi', '1 bunch'], ['bean_sprouts', '1 cup'], ['tomato', '1 tomato']], pantry: 'chili paste, soy sauce, ketchup', nu: [470, 17, 60, 18, 7],
    steps: ['Cube and fry tofu; cut sawi.', 'Fry chili paste, add eggs and scramble.', 'Add noodles, sauces and tomato; toss well.', 'Add sawi and bean sprouts, stir-fry 2 minutes.'] },
  { id: 'r19', n: 'Sambal Goreng Tempeh', e: '🌶️', desc: 'Tempeh and long beans in sweet-spicy sambal.', t: 25, sv: 3, tags: ['vegetarian', 'high_protein'],
    ing: [['tempeh', '2 packs'], ['long_beans', '1 bunch'], ['chili', '4 chilies'], ['onion', '1 onion']], pantry: 'oil, kicap manis, salt', nu: [290, 17, 15, 18, 6],
    steps: ['Cut tempeh into sticks and fry until crisp.', 'Cut long beans into short lengths.', 'Fry sliced onion and chili, add long beans.', 'Return tempeh with kicap manis and toss.'] },
  { id: 'r20', n: 'Sawi & Cendawan Stir-fry', e: '🍄', desc: 'Choy sum with mushrooms in garlic sauce.', t: 12, sv: 2, tags: ['quick', 'vegetarian', 'low_sugar', 'low_cal'],
    ing: [['sawi', '1 bunch'], ['mushroom', '1 pack'], ['garlic', '3 cloves']], pantry: 'oyster sauce, oil', nu: [95, 4, 8, 5, 3],
    steps: ['Slice mushrooms; cut sawi into lengths.', 'Fry garlic, add mushrooms and cook 2 minutes.', 'Add sawi and sauce, stir-fry until just wilted.'] },
  { id: 'r21', n: 'Kubis Goreng Telur', e: '🥗', desc: 'Cabbage, carrot and egg stir-fry.', t: 15, sv: 3, tags: ['quick', 'vegetarian', 'low_sugar', 'low_cal'],
    ing: [['cabbage', '½ cabbage'], ['eggs', '2 eggs'], ['carrot', '1 carrot'], ['garlic', '3 cloves']], pantry: 'oil, salt, pepper', nu: [150, 8, 10, 9, 5],
    steps: ['Shred cabbage and julienne carrot.', 'Fry garlic, add carrot then cabbage.', 'Push aside, scramble the eggs and mix through.', 'Season and serve.'] },
  { id: 'r22', n: 'Chicken Keledek Prep Box', e: '🍱', desc: 'Roast chicken, sweet potato and broccoli — 4 lunches.', t: 45, sv: 4, tags: ['high_protein', 'meal_prep', 'low_sugar'],
    ing: [['chicken', '600 g'], ['sweet_potato', '3 sweet potatoes'], ['broccoli', '1 head']], pantry: 'olive oil, paprika, salt, pepper', nu: [410, 35, 32, 14, 6],
    steps: ['Cube sweet potatoes, toss with oil and roast at 200°C for 15 minutes.', 'Add seasoned chicken pieces and roast 15 minutes more.', 'Add broccoli for the last 8 minutes.', 'Divide into 4 containers and refrigerate (up to 4 days).'] },
  { id: 'r23', n: 'Sardine Sandwich', e: '🥪', desc: 'Old-school sardine sandwich with timun.', t: 10, sv: 2, tags: ['quick', 'high_protein'],
    ing: [['sardines', '1 can'], ['bread', '4 slices'], ['onion', '1 onion'], ['cucumber', '½ cucumber'], ['chili', '1 chili']], pantry: 'lime juice, pepper', nu: [360, 20, 38, 14, 5],
    steps: ['Mash sardines with finely chopped onion and chili.', 'Add a squeeze of lime and pepper.', 'Spread on bread with sliced cucumber.'] },
  { id: 'r24', n: 'Papaya Banana Smoothie', e: '🍹', desc: 'Creamy smoothie for overripe fruit.', t: 5, sv: 2, tags: ['quick', 'vegetarian'],
    ing: [['papaya', '¼ papaya'], ['banana', '1 banana'], ['milk', '1 cup']], pantry: 'ice', nu: [180, 5, 36, 3, 28],
    steps: ['Add all ingredients to a blender with ice.', 'Blend until smooth and serve immediately.'] },
];

const EMOJI = {
  chicken: '🍗', beef: '🥩', minced_meat: '🥩', fish: '🐟', prawns: '🦐', eggs: '🥚', milk: '🥛', yogurt: '🥣', cheese: '🧀', butter: '🧈',
  tofu: '🧈', tempeh: '🫘', spinach: '🥬', kangkung: '🥬', sawi: '🥬', cabbage: '🥬', broccoli: '🥦', carrot: '🥕', tomato: '🍅', onion: '🧅',
  garlic: '🧄', potato: '🥔', sweet_potato: '🍠', cucumber: '🥒', long_beans: '🫛', bean_sprouts: '🌱', chili: '🌶️', lettuce: '🥬', capsicum: '🫑',
  mushroom: '🍄', corn: '🌽', lime: '🍋', banana: '🍌', apple: '🍎', papaya: '🍈', orange: '🍊', mango: '🥭', rice: '🍚', bread: '🍞',
  noodles: '🍜', oats: '🌾', tortilla: '🫓', santan: '🥥', sardines: '🥫',
};
const CATALOG_BY_KEY = Object.fromEntries(CATALOG.map((c) => [c.k, c]));

// Match a free-text item name to a catalogue key (longest alias wins)
function detectCatalogKey(name) {
  const s = ' ' + String(name || '').toLowerCase() + ' ';
  let best = null;
  let bestLen = 0;
  for (const c of CATALOG) {
    for (const a of [c.n.toLowerCase(), ...c.a]) {
      if (s.includes(a) && a.length > bestLen) {
        best = c.k;
        bestLen = a.length;
      }
    }
  }
  return best;
}

module.exports = { EMOJI, CATEGORIES, CATALOG, CATALOG_BY_KEY, RECIPES, detectCatalogKey };
