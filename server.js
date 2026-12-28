import http from "node:http";
import { readFile } from "node:fs/promises";

const { NVIDIA_API_KEY, APP_PASSWORD, USDA_API_KEY = "DEMO_KEY", PORT = 3000 } = process.env;
if (!NVIDIA_API_KEY || !APP_PASSWORD) { console.error("Set NVIDIA_API_KEY and APP_PASSWORD."); process.exit(1); }
const MODEL = process.env.MODEL || "google/diffusiongemma-26b-a4b-it";

async function post(url, body, headers = {}) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${new URL(url).hostname} returned ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

async function identify(image) {
  const prompt = `List each food in this photo. Reply with JSON only:
[{"name":"short label","search":"USDA FoodData Central search phrase including cooking method","grams":estimated edible weight}]
Include likely cooking oil or sauce as separate items. Reply [] if there is no food.`;
  const data = await post("https://integrate.api.nvidia.com/v1/chat/completions", {
    model: MODEL, max_tokens: 2000, temperature: 0.2,
    messages: [{ role: "user", content: [
      { type: "text", text: prompt },
      { type: "image_url", image_url: { url: `data:image/jpeg;base64,${image}` } }] }]
  }, { authorization: `Bearer ${NVIDIA_API_KEY}` });
  const text = data.choices[0].message.content ?? "";
  const json = text.match(/\[[\s\S]*\]/);
  if (!json) throw new Error("Could not read the food list. Try another photo.");
  return JSON.parse(json[0]);
}

// USDA values are per 100 g. Energy is 1008, or 2047/2048 on some Foundation foods.
async function lookup(query) {
  const data = await post(`https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${USDA_API_KEY}`,
    { query, pageSize: 8, dataType: ["Survey (FNDDS)", "Foundation", "SR Legacy"] });
  return data.foods.map(f => {
    const get = (...ids) => ids.map(id => f.foodNutrients.find(n => n.nutrientId === id)?.value).find(v => v != null);
    return { label: f.description, kcal: get(1008, 2048, 2047), protein: get(1003) ?? 0, carbs: get(1005) ?? 0, fat: get(1004) ?? 0 };
  }).filter(m => m.kcal != null).slice(0, 5);
}

const send = (res, code, body, type = "application/json") => {
  res.writeHead(code, { "content-type": type });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
};

http.createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/")
      return send(res, 200, await readFile(new URL("./public/index.html", import.meta.url)), "text/html; charset=utf-8");
    if (req.method === "POST" && req.url === "/analyze") {
      // Requiring JSON stops other websites from posting here and spending your API credit.
      if (req.headers["content-type"] !== "application/json") return send(res, 415, { error: "JSON only" });
      if (req.headers["x-app-password"] !== APP_PASSWORD) { await new Promise(r => setTimeout(r, 1000)); return send(res, 401, { error: "Wrong password." }); }
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 8e6) return send(res, 413, { error: "Photo is too large." });
      }
      const foods = await identify(JSON.parse(raw).image);
      const items = await Promise.all(foods.map(async f => ({ name: f.name, grams: Math.round(f.grams) || 0, matches: await lookup(f.search) })));
      return send(res, 200, { items });
    }
    send(res, 404, { error: "Not found" });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
}).listen(PORT, "0.0.0.0", () => console.log(`Open http://localhost:${PORT}`));
