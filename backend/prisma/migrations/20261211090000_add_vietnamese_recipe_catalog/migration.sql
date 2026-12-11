ALTER TABLE "Recipe"
    ADD COLUMN "cuisine" VARCHAR(100),
    ADD COLUMN "dietTags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "mealTypes" "MealType"[] NOT NULL DEFAULT ARRAY[]::"MealType"[],
    ADD COLUMN "instructions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "ingredientGuide" JSONB;

INSERT INTO "Recipe" (
    "id", "nameVi", "nameEn", "description", "servings", "prepTime", "cookTime",
    "cuisine", "dietTags", "mealTypes", "instructions", "ingredientGuide", "status", "updatedAt"
) VALUES
(
    '81ec0cde-6d60-4b6a-b287-4e10e9100031', 'Cháo nấm gừng', 'Ginger mushroom rice porridge',
    'Soft rice porridge with mushrooms, ginger, and scallions.', 2, 10, 25,
    'Vietnamese', ARRAY['vegan', 'vegetarian', 'pescatarian'], ARRAY['BREAKFAST', 'LUNCH']::"MealType"[],
    ARRAY[
      'Simmer the rice, water, and ginger until the grains break down. Stir occasionally.',
      'Slice the mushrooms and stir them into the porridge. Simmer until tender.',
      'Add salt to taste and finish with thinly sliced scallions.'
    ],
    '[
      {"name":"White rice","quantity":100,"unit":"g","keywords":["rice","gạo"]},
      {"name":"Shiitake mushrooms","quantity":150,"unit":"g","keywords":["mushrooms","nấm"]},
      {"name":"Fresh ginger","quantity":12,"unit":"g","keywords":["ginger","gừng"]},
      {"name":"Scallions","quantity":2,"unit":"stalks","keywords":["green onion","hành lá"]},
      {"name":"Water","quantity":1100,"unit":"ml","keywords":[]},
      {"name":"Salt","quantity":1,"unit":"pinch","keywords":[]}
    ]'::JSONB, 'PUBLISHED', CURRENT_TIMESTAMP
),
(
    '81ec0cde-6d60-4b6a-b287-4e10e9100032', 'Bánh mì trứng dưa leo', 'Egg and cucumber bánh mì',
    'A warm omelet sandwich with cucumber and fresh cilantro.', 2, 8, 8,
    'Vietnamese', ARRAY['vegetarian', 'pescatarian'], ARRAY['BREAKFAST', 'LUNCH']::"MealType"[],
    ARRAY[
      'Beat the eggs with sliced scallion and a pinch of salt.',
      'Heat the oil, add the eggs, and cook until the omelet is set.',
      'Split the rolls, divide the omelet between them, and add cucumber and cilantro.'
    ],
    '[
      {"name":"Plain wheat baguette rolls","quantity":2,"unit":"rolls","keywords":["bread","wheat","gluten","bánh mì"]},
      {"name":"Eggs","quantity":3,"unit":"eggs","keywords":["egg","eggs","trứng"]},
      {"name":"Cucumber","quantity":100,"unit":"g","keywords":["cucumber","dưa leo"]},
      {"name":"Scallion","quantity":1,"unit":"stalk","keywords":["green onion","hành lá"]},
      {"name":"Cilantro","quantity":10,"unit":"g","keywords":["coriander","rau mùi"]},
      {"name":"Canola oil","quantity":1,"unit":"tsp","keywords":[]},
      {"name":"Salt","quantity":1,"unit":"pinch","keywords":[]}
    ]'::JSONB, 'PUBLISHED', CURRENT_TIMESTAMP
),
(
    '81ec0cde-6d60-4b6a-b287-4e10e9100033', 'Gỏi cuốn đậu hũ', 'Tofu fresh rolls',
    'Rice paper rolls with tofu, cucumber, carrot, and mint.', 2, 20, 10,
    'Vietnamese', ARRAY['vegan', 'vegetarian', 'pescatarian'], ARRAY['LUNCH', 'DINNER']::"MealType"[],
    ARRAY[
      'Slice the tofu and pan-sear it in the canola oil. Cut the cucumber and carrot into thin strips.',
      'Briefly wet each rice paper sheet. Add tofu, vegetables, and mint, then fold and roll.',
      'Mix lime juice and soy sauce and serve alongside the rolls.'
    ],
    '[
      {"name":"Rice paper","quantity":8,"unit":"sheets","keywords":["bánh tráng"]},
      {"name":"Firm tofu","quantity":200,"unit":"g","keywords":["tofu","soy","soya","soybean","soybeans","đậu hũ","đậu nành"]},
      {"name":"Cucumber","quantity":120,"unit":"g","keywords":["dưa leo"]},
      {"name":"Carrot","quantity":100,"unit":"g","keywords":["cà rốt"]},
      {"name":"Mint leaves","quantity":12,"unit":"g","keywords":["mint","bạc hà"]},
      {"name":"Canola oil","quantity":1,"unit":"tsp","keywords":[]},
      {"name":"Lime juice","quantity":20,"unit":"ml","keywords":["lime","chanh"]},
      {"name":"Soy sauce","quantity":15,"unit":"ml","keywords":["soy","soya","wheat","gluten","nước tương","đậu nành"]}
    ]'::JSONB, 'PUBLISHED', CURRENT_TIMESTAMP
),
(
    '81ec0cde-6d60-4b6a-b287-4e10e9100034', 'Cơm gà sả', 'Lemongrass chicken rice bowl',
    'Warm lemongrass chicken over rice with cucumber and carrot.', 2, 12, 12,
    'Vietnamese', ARRAY[]::TEXT[], ARRAY['LUNCH', 'DINNER']::"MealType"[],
    ARRAY[
      'Thinly slice the cooked chicken and finely mince the tender lemongrass.',
      'Soften the lemongrass and garlic in the oil. Add chicken and soy sauce, then heat through.',
      'Divide the cooked rice between bowls. Top with chicken, cucumber, and shredded carrot.'
    ],
    '[
      {"name":"Cooked chicken breast","quantity":250,"unit":"g","keywords":["chicken","poultry","gà"]},
      {"name":"Cooked rice","quantity":320,"unit":"g","keywords":["rice","cơm"]},
      {"name":"Lemongrass","quantity":1,"unit":"stalk","keywords":["sả"]},
      {"name":"Garlic","quantity":2,"unit":"cloves","keywords":["tỏi"]},
      {"name":"Canola oil","quantity":1,"unit":"tbsp","keywords":[]},
      {"name":"Soy sauce","quantity":15,"unit":"ml","keywords":["soy","soya","wheat","gluten","nước tương","đậu nành"]},
      {"name":"Cucumber","quantity":100,"unit":"g","keywords":["dưa leo"]},
      {"name":"Carrot","quantity":80,"unit":"g","keywords":["cà rốt"]}
    ]'::JSONB, 'PUBLISHED', CURRENT_TIMESTAMP
),
(
    '81ec0cde-6d60-4b6a-b287-4e10e9100035', 'Bún tôm chanh rau thơm', 'Lime shrimp vermicelli bowl',
    'Rice vermicelli with cooked shrimp, fresh herbs, and lime.', 2, 15, 8,
    'Vietnamese', ARRAY['pescatarian'], ARRAY['LUNCH', 'DINNER']::"MealType"[],
    ARRAY[
      'Prepare the vermicelli according to its package directions. Drain and rinse under cold water.',
      'Slice the cucumber and toss the vermicelli with cooked shrimp, cucumber, and cilantro.',
      'Stir lime juice into the fish sauce and drizzle over the bowls just before serving.'
    ],
    '[
      {"name":"Rice vermicelli","quantity":150,"unit":"g","keywords":["rice noodles","bún"]},
      {"name":"Cooked shrimp","quantity":200,"unit":"g","keywords":["shrimp","prawn","prawns","shellfish","crustacean","tôm"]},
      {"name":"Cucumber","quantity":150,"unit":"g","keywords":["dưa leo"]},
      {"name":"Cilantro","quantity":15,"unit":"g","keywords":["coriander","rau mùi"]},
      {"name":"Lime juice","quantity":25,"unit":"ml","keywords":["lime","chanh"]},
      {"name":"Fish sauce","quantity":15,"unit":"ml","keywords":["fish","anchovy","anchovies","nước mắm","cá"]}
    ]'::JSONB, 'PUBLISHED', CURRENT_TIMESTAMP
),
(
    '81ec0cde-6d60-4b6a-b287-4e10e9100036', 'Canh bí đỏ đậu xanh', 'Pumpkin and mung bean soup',
    'A warm pumpkin soup with split mung beans and ginger.', 2, 12, 30,
    'Vietnamese', ARRAY['vegan', 'vegetarian', 'pescatarian'], ARRAY['LUNCH', 'DINNER']::"MealType"[],
    ARRAY[
      'Rinse the split mung beans. Simmer them in water with thinly sliced ginger.',
      'Cut the peeled pumpkin into small cubes. Add it when the beans start to soften.',
      'Simmer until the pumpkin and beans are tender, then season with salt.'
    ],
    '[
      {"name":"Pumpkin","quantity":300,"unit":"g","keywords":["squash","bí đỏ"]},
      {"name":"Split mung beans","quantity":90,"unit":"g","keywords":["mung bean","mung beans","beans","legume","đậu xanh"]},
      {"name":"Fresh ginger","quantity":10,"unit":"g","keywords":["ginger","gừng"]},
      {"name":"Water","quantity":850,"unit":"ml","keywords":[]},
      {"name":"Salt","quantity":1,"unit":"pinch","keywords":[]}
    ]'::JSONB, 'PUBLISHED', CURRENT_TIMESTAMP
)
ON CONFLICT ("id") DO NOTHING;
