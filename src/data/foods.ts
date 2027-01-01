// Typical values per 100 g; "-" = unknown
export const COLS = ["calories","protein_g","carbs_g","fat_g","fiber_g","sugar_g","added_sugar_g","sat_fat_g","mono_fat_g","poly_fat_g","sodium_mg","potassium_mg","calcium_mg","iron_mg","magnesium_mg","zinc_mg","vit_a_ug","vit_c_mg","vit_d_ug","vit_e_mg","vit_k_ug","b1_mg","b2_mg","b3_mg","b6_mg","folate_ug","b12_ug"];
// name | aliases | group | state | unit=grams | values (see COLS)
const RAW = `
Chicken breast, cooked|grilled chicken,roast chicken breast|protein|cooked|piece=170,serving=120,cup=140|165 31 0 3.6 0 0 0 1 1.2 0.8 74 256 15 1 29 1 6 0 0.1 0.3 0.3 0.07 0.11 13.7 0.6 4 0.3
Chicken breast, raw|raw chicken breast|protein|raw|piece=200,serving=150|120 22.5 0 2.6 0 0 0 0.6 0.7 0.4 45 334 5 0.4 28 0.7 7 0 0.1 0.2 0.2 0.09 0.18 9.6 0.8 9 0.2
Chicken thigh, cooked|chicken thigh|protein|cooked|piece=90,serving=120|209 26 0 10.9 0 0 0 3 4.2 2.5 88 240 12 1.3 24 2.6 20 0 0.1 0.3 3.5 0.07 0.23 6.5 0.35 8 0.3
Chicken curry|chicken gravy,murgh curry|mixed|cooked|bowl=250,serving=250,cup=240|125 12 4.5 6.8 1 1.8 0 1.6 2.6 1.9 340 230 25 1.1 20 1 25 4 0.1 1 5 0.06 0.12 4 0.25 12 0.2
Egg, whole, boiled|egg,boiled egg,eggs|protein|cooked|piece=50,large=50,serving=100|155 12.6 1.1 10.6 0 1.1 0 3.3 4.1 1.4 124 126 50 1.2 10 1 149 0 2.2 1 0.3 0.07 0.51 0.06 0.12 44 1.1
Egg white, cooked|egg whites|protein|cooked|piece=33,serving=100|52 10.9 0.7 0.2 0 0.7 0 0 0 0 166 163 7 0.1 11 0 0 0 0 0 0 0 0.44 0.1 0 4 0.1
Omelette, plain|omelet|protein|cooked|serving=120,piece=60|154 10.6 0.6 11.7 0 0.3 0 3.3 4.8 2.6 155 117 48 1.5 11 1.1 172 0 1.7 1.3 4.5 0.03 0.38 0.06 0.14 39 0.8
Salmon, cooked|grilled salmon|protein|cooked|fillet=150,serving=120|206 22 0 12.4 0 0 0 2.5 4.2 4.6 61 384 15 0.3 30 0.4 69 3.7 13.1 1.1 0.1 0.34 0.14 8 0.65 34 2.8
Tuna, canned in water|tuna|protein|ready|can=120,serving=85|116 25.5 0 0.8 0 0 0 0.2 0.2 0.3 247 237 11 1.5 27 0.8 17 0 1.2 0.3 0.2 0.03 0.07 13.3 0.35 4 3
White fish, cooked|fish,cod,tilapia|protein|cooked|fillet=120,serving=120|115 24 0 1.8 0 0 0 0.6 0.6 0.4 70 320 15 0.6 33 0.5 8 0 2 0.7 0.6 0.08 0.07 3.8 0.2 8 1.4
Prawns, cooked|shrimp,shrimps|protein|cooked|serving=100,piece=8|99 24 0.2 0.3 0 0 0 0.1 0.1 0.1 111 259 70 0.5 39 1.6 0 0 0 1.4 0.3 0.03 0.02 2.7 0.27 19 1.4
Beef mince, lean, cooked|ground beef,beef|protein|cooked|serving=120,patty=100|217 26 0 11.8 0 0 0 4.7 5 0.4 72 318 18 2.6 21 6.3 4 0 0.1 0.4 1.2 0.05 0.18 5.4 0.38 8 2.6
Mutton curry|lamb curry,goat curry|mixed|cooked|bowl=250,serving=250|160 14 3.5 10 0.8 1.4 0 3.8 4 1 350 240 22 1.8 20 2.8 12 3 0.1 0.6 4 0.08 0.17 4 0.18 14 1.4
Pork loin, cooked|pork|protein|cooked|serving=120|197 27 0 9 0 0 0 3 4 0.9 55 380 15 0.8 26 2.2 2 0.5 0.8 0.2 0 0.7 0.25 6.8 0.55 4 0.6
Paneer|cottage cheese indian|dairy|ready|serving=100,cube=15,piece=15|296 19 3.5 23 0 2.6 0 14.5 6.3 0.8 22 90 480 0.2 20 2.5 190 0 0.3 0.5 1.5 0.02 0.3 0.1 0.06 20 0.9
Tofu, firm|tofu|protein|ready|serving=100,block=350|144 17 2.8 8.7 2.3 0.6 0 1.3 1.9 4.9 14 237 350 2.7 58 1.6 0 0.2 0 0 2.4 0.16 0.1 0.4 0.09 29 0
Soy chunks, dry|soya chunks,tvp|protein|raw|serving=50,cup=60|345 52 33 0.5 13 7 0 0.1 0.1 0.2 20 2200 350 20 290 4.8 0 0 0 0.1 2 0.6 0.25 2.5 0.55 300 0
Whey protein powder|whey,protein shake,protein powder|supplement|ready|scoop=30,serving=30|390 78 8 5.5 1 5 1 2.5 1.5 0.5 200 500 450 1 70 2 - - - - - - - - - - 2
Milk, whole|full cream milk|dairy|ready|glass=250,cup=244,serving=250|61 3.2 4.8 3.3 0 4.8 0 1.9 0.8 0.2 43 132 113 0 10 0.4 46 0 1.3 0.1 0.3 0.05 0.17 0.09 0.04 5 0.45
Milk, skimmed|skim milk,toned milk|dairy|ready|glass=250,cup=245,serving=250|35 3.4 5 0.1 0 5 0 0.1 0 0 42 156 122 0 11 0.4 61 0 1.2 0 0 0.05 0.18 0.09 0.04 5 0.5
Curd, plain|yogurt,yoghurt,dahi|dairy|ready|cup=245,bowl=200,serving=150|61 3.5 4.7 3.3 0 4.7 0 2.1 0.9 0.1 46 155 121 0.1 12 0.6 27 0.5 0.1 0.1 0.2 0.03 0.14 0.08 0.03 7 0.37
Greek yogurt, plain low fat|greek yoghurt,skyr|dairy|ready|cup=245,serving=170|73 10 3.9 1.9 0 3.6 0 1.2 0.5 0.1 34 141 115 0 11 0.6 15 0.8 0 0 0 0.04 0.23 0.2 0.06 12 0.52
Cheddar cheese|cheese|dairy|ready|slice=20,serving=30|403 23 3.1 33 0 0.5 0 19 9 0.9 650 76 710 0.1 27 3.6 330 0 0.6 0.7 2.4 0.03 0.43 0.06 0.07 27 1.1
Cottage cheese, low fat|cottage cheese|dairy|ready|cup=226,serving=113|82 11 4.3 2.3 0 4 0 1.2 0.5 0.1 320 120 100 0.1 9 0.5 40 0 0 0.1 0 0.02 0.22 0.1 0.05 10 0.5
Lentils, cooked|dal,daal,dal tadka,masoor,moong dal|legume|cooked|bowl=200,cup=198,serving=200,katori=150|116 9 20 0.4 7.9 1.8 0 0.1 0.1 0.2 2 369 19 3.3 36 1.3 0 1.5 0 0.1 1.7 0.17 0.07 1.1 0.18 181 0
Chickpeas, cooked|chole,chana,garbanzo|legume|cooked|cup=164,bowl=200,serving=164,katori=150|164 8.9 27 2.6 7.6 4.8 0 0.3 0.6 1.2 7 291 49 2.9 48 1.5 1 1.3 0 0.4 4 0.12 0.06 0.5 0.14 172 0
Kidney beans, cooked|rajma,red beans|legume|cooked|cup=177,bowl=200,serving=177,katori=150|127 8.7 23 0.5 6.4 0.3 0 0.1 0 0.3 2 403 28 2.9 45 1.1 0 1.2 0 0 8.4 0.16 0.06 0.6 0.12 130 0
Black beans, cooked|black beans|legume|cooked|cup=172,serving=172|132 8.9 24 0.5 8.7 0.3 0 0.1 0 0.2 1 355 27 2.1 70 1.1 0 0 0 0.9 3.3 0.24 0.06 0.5 0.07 149 0
Hummus|houmous|legume|ready|tbsp=15,serving=60|237 7.8 15 18 5.5 0.6 0 2.5 5.3 8.5 430 312 47 2.5 71 1.4 1 0 0 1.7 17 0.15 0.11 0.9 0.14 50 0
Rice, white, cooked|rice,steamed rice,chawal,basmati|grain|cooked|cup=158,bowl=200,serving=158,katori=120|130 2.7 28 0.3 0.4 0.1 0 0.1 0.1 0.1 1 35 10 0.2 12 0.5 0 0 0 0 0 0.02 0.01 0.4 0.09 3 0
Rice, white, raw|uncooked rice|grain|raw|cup=185,serving=60|365 7.1 80 0.7 1.3 0.1 0 0.2 0.2 0.2 5 115 28 0.8 25 1.1 0 0 0 0.1 0.1 0.07 0.05 1.6 0.16 8 0
Rice, brown, cooked|brown rice|grain|cooked|cup=195,serving=195|123 2.7 26 1 1.6 0.2 0 0.3 0.4 0.4 4 86 3 0.6 39 0.7 0 0 0 0.2 0.2 0.18 0.07 2.6 0.12 9 0
Roti, whole wheat|chapati,chapatti,phulka|grain|cooked|piece=40,serving=80|297 9.8 56 3.7 9 2 0 0.7 0.9 1.6 250 250 40 3 85 1.9 0 0 0 0.8 2 0.3 0.1 4.5 0.25 35 0
Naan|butter naan|grain|cooked|piece=90,serving=90|291 9.6 50 5.7 2.2 3.5 2.5 1.2 1.7 2.1 465 125 84 3.2 26 0.8 2 0 0 0.6 3 0.6 0.4 5 0.07 110 0
Paratha, plain|parantha|grain|cooked|piece=80,serving=80|326 6.4 45 13.2 5 2 0 5 4.5 1.5 450 139 25 1.6 37 0.8 2 0 0 1 3 0.11 0.08 1.8 0.08 20 0
Bread, whole wheat|brown bread,wholemeal bread|grain|ready|slice=32,serving=64|252 12.5 43 3.5 6 4.3 3.5 0.7 0.6 1.6 450 254 161 2.5 76 1.8 0 0 0 2.7 7.8 0.39 0.17 4.4 0.21 42 0
Bread, white|white bread,toast|grain|ready|slice=28,serving=56|266 8.9 49 3.3 2.7 5.3 4.5 0.7 0.6 1.6 490 126 144 3.6 27 0.9 0 0 0 0.2 0.2 0.5 0.25 4.8 0.09 110 0
Oats, dry|oatmeal,rolled oats,porridge oats|grain|raw|cup=81,serving=40|379 13.2 67.7 6.5 10.1 1 0 1.1 2 2.3 6 362 52 4.3 138 3.6 0 0 0 0.4 2 0.46 0.16 1.1 0.1 32 0
Pasta, cooked|spaghetti,macaroni|grain|cooked|cup=140,serving=180|158 5.8 31 0.9 1.8 0.6 0 0.2 0.1 0.3 1 44 7 1.3 18 0.5 0 0 0 0.1 0 0.27 0.14 1.7 0.05 83 0
Quinoa, cooked|quinoa|grain|cooked|cup=185,serving=185|120 4.4 21 1.9 2.8 0.9 0 0.2 0.5 1.1 7 172 17 1.5 64 1.1 0 0 0 0.6 0 0.11 0.11 0.4 0.12 42 0
Poha, cooked|flattened rice|mixed|cooked|bowl=200,serving=200|150 2.8 26 4 1.5 1.5 0 0.5 1.6 1.7 250 90 15 2.5 18 0.4 8 5 0 0.8 5 0.06 0.03 0.9 0.08 12 0
Idli|idly|grain|cooked|piece=40,serving=120|140 4.5 29 0.5 1.5 0.5 0 0.1 0.1 0.2 240 75 15 0.7 18 0.5 0 0 0 0.1 0.5 0.07 0.04 0.6 0.06 20 0
Dosa, plain|dosai|grain|cooked|piece=90,serving=90|185 4.2 31 4.8 1.6 0.6 0 0.7 2 1.9 300 90 16 0.9 22 0.6 0 0 0 0.9 1 0.08 0.04 0.7 0.07 22 0
Upma|rava upma|mixed|cooked|bowl=200,serving=200|135 3.2 20 4.6 1.6 1 0 0.8 1.7 1.8 280 80 15 0.9 16 0.4 15 3 0 0.8 5 0.1 0.05 0.9 0.06 20 0
Khichdi|khichri|mixed|cooked|bowl=250,serving=250|110 4 18 2.4 2 0.5 0 1.1 0.7 0.3 220 120 12 0.9 20 0.6 15 1 0 0.2 1 0.07 0.04 0.6 0.07 45 0
Chicken biryani|biryani|mixed|cooked|plate=300,bowl=250,serving=300|165 8.5 19 6 0.9 1.3 0 1.8 2.3 1.4 370 160 22 1 18 0.9 18 2 0.1 0.7 3 0.06 0.08 2.6 0.17 12 0.2
Palak paneer|saag paneer|mixed|cooked|bowl=200,serving=200|145 7.5 5 11 2 1.5 0 5 3.5 1.5 320 300 230 1.9 45 1.1 300 12 0.1 1.8 200 0.06 0.17 0.5 0.13 75 0.3
Samosa|vegetable samosa|snack|cooked|piece=60,serving=120|308 4.7 32 18 2.1 1.6 0 6 6 4 420 200 25 1.3 20 0.5 10 6 0 1.5 8 0.2 0.1 1.8 0.12 30 0
Potato, boiled|potato,aloo|vegetable|cooked|piece=150,serving=150,cup=156|87 1.9 20 0.1 1.8 0.9 0 0 0 0 4 379 5 0.3 22 0.3 0 13 0 0 2.1 0.1 0.02 1.4 0.3 10 0
French fries|fries,chips|snack|cooked|serving=115|312 3.4 41 15 3.8 0.3 0 2.3 6 5.3 210 579 18 0.8 35 0.5 0 4.7 0 1.7 11 0.17 0.04 3 0.37 30 0
Sweet potato, baked|sweet potato,shakarkandi|vegetable|cooked|piece=130,cup=200,serving=130|90 2 21 0.2 3.3 6.5 0 0.1 0 0.1 36 475 38 0.7 27 0.3 961 19.6 0 0.7 2.3 0.11 0.11 1.5 0.29 6 0
Spinach, cooked|palak,spinach|vegetable|cooked|cup=180,serving=90|23 3 3.8 0.3 2.4 0.4 0 0 0 0.1 70 466 136 3.6 87 0.8 524 9.8 0 2.1 494 0.1 0.24 0.5 0.24 146 0
Spinach, raw|raw spinach,baby spinach|vegetable|raw|cup=30,serving=60|23 2.9 3.6 0.4 2.2 0.4 0 0.1 0 0.2 79 558 99 2.7 79 0.5 469 28 0 2 483 0.08 0.19 0.7 0.2 194 0
Broccoli, cooked|broccoli|vegetable|cooked|cup=156,serving=100|35 2.4 7.2 0.4 3.3 1.4 0 0.1 0 0.2 41 293 40 0.7 21 0.5 77 65 0 1.5 141 0.06 0.12 0.6 0.2 108 0
Cauliflower, cooked|gobi,gobhi|vegetable|cooked|cup=124,serving=124|23 1.8 4.1 0.5 2.3 2.1 0 0.1 0 0.2 15 142 16 0.3 9 0.2 1 44 0 0.1 14 0.04 0.05 0.4 0.17 44 0
Carrot, raw|carrot,gajar|vegetable|raw|piece=61,cup=128,serving=61|41 0.9 9.6 0.2 2.8 4.7 0 0 0 0.1 69 320 33 0.3 12 0.2 835 5.9 0 0.7 13 0.07 0.06 1 0.14 19 0
Tomato, raw|tomato,tamatar|vegetable|raw|piece=123,cup=180,serving=123|18 0.9 3.9 0.2 1.2 2.6 0 0 0 0.1 5 237 10 0.3 11 0.2 42 13.7 0 0.5 7.9 0.04 0.02 0.6 0.08 15 0
Cucumber|kheera|vegetable|raw|cup=104,piece=300,serving=104|15 0.7 3.6 0.1 0.5 1.7 0 0 0 0 2 147 16 0.3 13 0.2 5 2.8 0 0 16 0.03 0.03 0.1 0.04 7 0
Onion, raw|onion,pyaz|vegetable|raw|piece=110,serving=55|40 1.1 9.3 0.1 1.7 4.2 0 0 0 0 4 146 23 0.2 10 0.2 0 7.4 0 0 0.4 0.05 0.03 0.1 0.12 19 0
Bell pepper, red|capsicum,pepper|vegetable|raw|piece=119,cup=149,serving=119|31 1 6 0.3 2.1 4.2 0 0 0 0.1 4 211 7 0.4 12 0.3 157 128 0 1.6 4.9 0.05 0.09 1 0.29 46 0
Green peas, cooked|peas,matar|vegetable|cooked|cup=160,serving=80|84 5.4 15.6 0.2 5.5 5.9 0 0 0 0.1 3 271 27 1.5 39 1.2 40 14 0 0.1 26 0.26 0.15 2 0.22 63 0
Mushrooms, cooked|mushroom|vegetable|cooked|cup=156,serving=78|28 2.2 5.3 0.5 2.2 2.3 0 0.1 0 0.2 2 356 6 1.7 12 0.9 0 4 0.2 0 0 0.07 0.3 4.5 0.1 18 0
Mixed vegetable sabzi|sabzi,mixed vegetables,vegetable curry|vegetable|cooked|bowl=150,serving=150,katori=120|90 2.3 9 5.2 3 3 0 0.8 2 2 280 250 35 1 22 0.4 180 18 0 1.3 30 0.08 0.06 0.9 0.15 35 0
Green salad|salad|vegetable|raw|bowl=150,serving=150,cup=55|18 1.2 3.5 0.2 1.6 1.8 0 0 0 0.1 20 220 28 0.7 13 0.2 210 15 0 0.5 60 0.05 0.05 0.5 0.08 65 0
Banana|kela|fruit|raw|piece=118,serving=118|89 1.1 23 0.3 2.6 12.2 0 0.1 0 0.1 1 358 5 0.3 27 0.2 3 8.7 0 0.1 0.5 0.03 0.07 0.7 0.37 20 0
Apple|seb|fruit|raw|piece=182,serving=182|52 0.3 13.8 0.2 2.4 10.4 0 0 0 0.1 1 107 6 0.1 5 0 3 4.6 0 0.2 2.2 0.02 0.03 0.1 0.04 3 0
Orange|santra|fruit|raw|piece=140,serving=140|47 0.9 11.8 0.1 2.4 9.4 0 0 0 0 0 181 40 0.1 10 0.1 11 53 0 0.2 0 0.09 0.04 0.3 0.06 30 0
Mango|aam|fruit|raw|piece=200,cup=165,serving=165|60 0.8 15 0.4 1.6 13.7 0 0.1 0.1 0.1 1 168 11 0.2 10 0.1 54 36 0 0.9 4.2 0.03 0.04 0.7 0.12 43 0
Papaya|papita|fruit|raw|cup=145,serving=145|43 0.5 10.8 0.3 1.7 7.8 0 0.1 0.1 0.1 8 182 20 0.3 21 0.1 47 61 0 0.3 2.6 0.02 0.03 0.4 0.04 37 0
Berries, mixed|blueberries,strawberries,berries|fruit|raw|cup=145,serving=145|48 0.8 11.5 0.4 3.2 7 0 0 0 0.2 1 120 15 0.4 12 0.2 2 35 0 0.5 12 0.03 0.03 0.5 0.05 18 0
Grapes|angoor|fruit|raw|cup=151,serving=151|69 0.7 18 0.2 0.9 15.5 0 0.1 0 0 2 191 10 0.4 7 0.1 3 3.2 0 0.2 14.6 0.07 0.07 0.2 0.09 2 0
Avocado|avocado|fruit|raw|piece=150,serving=75|160 2 8.5 14.7 6.7 0.7 0 2.1 9.8 1.8 7 485 12 0.6 29 0.6 7 10 0 2.1 21 0.07 0.13 1.7 0.26 81 0
Dates|khajur|fruit|ready|piece=8,serving=24|282 2.5 75 0.4 8 63 0 0 0 0 2 656 39 1 43 0.3 0 0.4 0 0 2.7 0.05 0.07 1.3 0.17 19 0
Almonds|badam|nuts|ready|piece=1.2,handful=28,serving=28|579 21 21.6 50 12.5 4.4 0 3.8 31.6 12.3 1 733 269 3.7 270 3.1 0 0 0 25.6 0 0.2 1.14 3.6 0.14 44 0
Walnuts|akhrot|nuts|ready|piece=4,handful=28,serving=28|654 15 13.7 65 6.7 2.6 0 6.1 8.9 47 2 441 98 2.9 158 3.1 1 1.3 0 0.7 2.7 0.34 0.15 1.1 0.54 98 0
Cashews|kaju|nuts|ready|piece=1.6,handful=28,serving=28|553 18 30 44 3.3 5.9 0 7.8 23.8 7.8 12 660 37 6.7 292 5.8 0 0.5 0 0.9 34 0.42 0.06 1.1 0.42 25 0
Peanuts, roasted|moongphali,peanuts|nuts|ready|handful=28,serving=28|587 24 21 50 8.4 4.9 0 7.7 26 9.8 6 634 58 1.6 178 2.8 0 0 0 4.9 0 0.15 0.2 14.4 0.47 97 0
Peanut butter|pb|nuts|ready|tbsp=16,serving=32|598 22 22 51 5 10.5 5 10 26 12.5 430 560 49 1.7 168 2.5 0 0 0 9 0.3 0.15 0.19 13 0.44 87 0
Chia seeds|chia|nuts|raw|tbsp=12,serving=24|486 16.5 42 31 34 0 0 3.3 2.3 23.7 16 407 631 7.7 335 4.6 0 1.6 0 0.5 - 0.62 0.17 8.8 - 49 0
Pumpkin seeds|pepitas|nuts|ready|tbsp=10,handful=28,serving=28|559 30 10.7 49 6 1.4 0 8.7 16 21 7 809 46 8.8 592 7.8 1 1.9 0 2.2 7.3 0.27 0.15 5 0.14 58 0
Olive oil|evoo|fat|ready|tsp=4.5,tbsp=13.5,serving=13.5|884 0 0 100 0 0 0 13.8 73 10.5 2 1 1 0.6 0 0 0 0 0 14.4 60 0 0 0 0 0 0
Vegetable oil|cooking oil,sunflower oil,refined oil|fat|ready|tsp=4.5,tbsp=13.5,serving=13.5|884 0 0 100 0 0 0 11 35 50 0 0 0 0.1 0 0 0 0 0 30 20 0 0 0 0 0 0
Ghee|clarified butter|fat|ready|tsp=4.5,tbsp=13,serving=13|876 0.3 0 99.5 0 0 0 62 29 3.7 2 5 4 0 0 0 840 0 0 2.8 8.6 0 0 0 0 0 0
Butter|salted butter|fat|ready|tsp=4.7,tbsp=14,serving=14|717 0.9 0.1 81 0 0.1 0 51 21 3 640 24 24 0 2 0.1 684 0 0 2.3 7 0 0.03 0 0 3 0.2
Sugar|white sugar,cheeni|sweet|ready|tsp=4,tbsp=12.5,serving=4|387 0 100 0 0 100 100 0 0 0 1 2 1 0 0 0 0 0 0 0 0 0 0.02 0 0 0 0
Honey|shahad|sweet|ready|tsp=7,tbsp=21,serving=21|304 0.3 82 0 0.2 82 82 0 0 0 4 52 6 0.4 2 0.2 0 0.5 0 0 0 0 0.04 0.1 0.02 2 0
Dark chocolate, 70%+|chocolate|sweet|ready|piece=10,serving=30|598 7.8 46 43 10.9 24 23 24.5 12.8 1.3 20 715 73 11.9 228 3.3 2 0 0 0.6 7.3 0.03 0.08 1.1 0.04 - 0.3
Ice cream, vanilla|ice cream|sweet|ready|scoop=66,serving=132|207 3.5 23.6 11 0.7 21 16 6.8 3 0.5 80 199 128 0.1 14 0.7 118 0.6 0.2 0.3 0.3 0.04 0.24 0.1 0.05 5 0.4
Biscuits, plain sweet|cookies,biscuit|sweet|ready|piece=8,serving=32|470 6.5 70 18 2 22 21 8 6.5 2 380 130 40 2.5 18 0.6 0 0 0 1 4 0.3 0.2 3 0.05 50 0
Pizza, cheese|pizza|mixed|cooked|slice=107,serving=214|266 11.4 33 9.8 2.3 3.6 1.5 4.5 2.6 1.7 598 172 188 2.5 24 1.3 69 1.4 0 0.8 6.5 0.39 0.19 3.8 0.08 93 0.4
Cheeseburger|burger|mixed|cooked|piece=150,serving=150|260 13.5 25 12 1.3 5.5 4 5 4.5 1 560 210 140 2.3 21 2.2 40 1 0.1 0.5 5 0.25 0.25 4.3 0.15 50 1
Instant noodles, cooked|maggi,ramen|mixed|cooked|packet=350,serving=350,cup=240|100 2.1 13.5 4 0.7 0.5 0.3 1.9 1.5 0.4 420 35 7 0.8 6 0.2 0 0 0 0.5 2 0.1 0.06 1.1 0.02 20 0
Tea with milk and sugar|chai,masala chai,milk tea|drink|ready|cup=150,serving=150|45 1 7 1.1 0 7 5 0.7 0.3 0 15 60 38 0 5 0.1 14 0 0.4 0 0.1 0.01 0.06 0.1 0.01 4 0.12
Coffee, black|coffee,espresso|drink|ready|cup=240,serving=240|1 0.1 0 0 0 0 0 0 0 0 2 49 2 0 3 0 0 0 0 0 0.1 0.01 0.08 0.2 0 2 0
Cola|soft drink,soda,coke,pepsi|drink|ready|can=330,glass=250,serving=330|42 0 10.6 0 0 10.6 10.6 0 0 0 4 2 2 0 0 0 0 0 0 0 0 0 0 0 0 0 0
Orange juice|juice|drink|ready|glass=250,cup=248,serving=250|45 0.7 10.4 0.2 0.2 8.4 0 0 0 0 1 200 11 0.2 11 0.1 10 50 0 0 0.1 0.09 0.03 0.4 0.04 30 0
Beer|lager|drink|ready|can=330,pint=500,serving=330|43 0.5 3.6 0 0 0 0 0 0 0 4 27 4 0 6 0 0 0 0 0 0 0.01 0.03 0.5 0.05 6 0
Coconut water|nariyal pani|drink|ready|glass=250,serving=250|19 0.7 3.7 0.2 1.1 2.6 0 0.2 0 0 105 250 24 0.3 25 0.1 0 2.4 0 0 0 0.03 0.06 0.1 0.03 3 0
`;
export interface SeedFood { name: string; aliases: string[]; group: string; state: string; units: Record<string, number>; nutrients: Record<string, number> }
export const SEED_FOODS: SeedFood[] = RAW.trim().split("\n").map((line) => {
  const [name, aliases, group, state, units, vals] = line.split("|");
  const v = vals.trim().split(/\s+/);
  if (v.length !== COLS.length) throw new Error(`Food row "${name}" has ${v.length} values, expected ${COLS.length}`);
  return {
    name, aliases: aliases.split(","), group, state,
    units: Object.fromEntries(units.split(",").map((u) => { const [k, g] = u.split("="); return [k, +g]; })),
    nutrients: Object.fromEntries(COLS.flatMap((c, i) => (v[i] === "-" ? [] : [[c, +v[i]]]))),
  };
});
