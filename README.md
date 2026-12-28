# PlateCheck

Photo calorie tracker. An NVIDIA-hosted vision model identifies foods and estimates weights; calories and macros come from USDA FoodData Central.

## Deploy on Render
New Web Service from this repo. Build command: `npm install`. Start command: `npm start`.
Environment variables: `NVIDIA_API_KEY` (build.nvidia.com), `USDA_API_KEY` (fdc.nal.usda.gov/api-key-signup), `APP_PASSWORD` (long, your choice).
Optional `MODEL` overrides the vision model.

## Accuracy
Per-100 g values are USDA's. The food match and the weight are estimates, so check both and weigh food when it matters.
Photos are sent to NVIDIA; food search terms are sent to USDA.
