import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import rateLimit from "express-rate-limit";
import { Client, handle_file } from "@gradio/client";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;
const SPACE = process.env.HF_SPACE || "Lightricks/LTX-2-3";
const HF_TOKEN = process.env.HF_TOKEN || "";

app.use(express.json({ limit: "12mb" }));
app.use("/api/", rateLimit({ windowMs: 60_000, limit: 20 }));

app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "index.html")));

app.get("/api/status", (_req, res) => {
  res.json({
    app: "SAGAR AI VIDEO STUDIO",
    server: "online",
    space: SPACE,
    tokenSet: Boolean(HF_TOKEN),
    busy
  });
});

let clientPromise = null;
function getClient() {
  if (!clientPromise) {
    const opts = HF_TOKEN ? { hf_token: HF_TOKEN, token: HF_TOKEN } : {};
    clientPromise = Client.connect(SPACE, opts).catch((e) => {
      clientPromise = null;
      throw e;
    });
  }
  return clientPromise;
}

const SIZES = {
  low: { "9:16": [512, 768], "16:9": [768, 512], "1:1": [768, 768] },
  high: { "9:16": [1024, 1536], "16:9": [1536, 1024], "1:1": [1024, 1024] }
};

let busy = false;

function friendlyError(e) {
  const m = String((e && (e.message || e.detail)) || e || "").toLowerCase();
  if (m.includes("quota") || m.includes("gpu") || m.includes("zerogpu"))
    return "आजको फ्री GPU कोटा सकियो वा Space व्यस्त छ। केही घण्टा पछि फेरि प्रयास गर्नुहोस्।";
  if (m.includes("queue") || m.includes("busy") || m.includes("full"))
    return "Space मा धेरै मान्छेको लाइन छ। केही बेर पछि फेरि प्रयास गर्नुहोस्।";
  if (m.includes("token") || m.includes("401") || m.includes("unauthor"))
    return "Hugging Face token ठीक छैन। Render मा HF_TOKEN जाँच्नुहोस्।";
  if (m.includes("not found") || m.includes("404") || m.includes("sleep") || m.includes("paused"))
    return "Space अहिले उपलब्ध छैन वा सुतिरहेको छ। केही बेर पछि फेरि प्रयास गर्नुहोस्।";
  return "भिडियो बनेन: " + String((e && (e.message || e.detail)) || "अज्ञात गल्ती").slice(0, 160);
}

async function pickEndpoint(client) {
  try {
    const api = await client.view_api();
    const named = (api && api.named_endpoints) || {};
    const names = Object.keys(named);
    if (names.includes("/generate_video")) return "/generate_video";
    const hit = names.find((n) =>
      (named[n].parameters || []).some((p) => (p.parameter_name || p.label) === "duration")
    );
    if (hit) return hit;
  } catch (_) {}
  return "/generate_video";
}

function findVideoUrl(data) {
  const v = Array.isArray(data) ? data[0] : data;
  if (!v) return null;
  if (typeof v === "string") return v;
  return v.url || (v.video && v.video.url) || null;
}

app.post("/api/video", async (req, res) => {
  const { prompt, image, duration, aspect, quality, enhance } = req.body || {};
  if (typeof prompt !== "string" || prompt.trim().length < 3) {
    return res.status(400).json({ ok: false, message: "कम्तीमा ३ अक्षरको भिडियो आइडिया लेख्नुहोस्।" });
  }
  if (!HF_TOKEN) {
    return res.status(503).json({ ok: false, message: "Render मा HF_TOKEN राखिएको छैन।" });
  }
  if (busy) {
    return res.status(429).json({ ok: false, message: "अर्को भिडियो बनिरहेको छ। सकिएपछि फेरि थिच्नुहोस्।" });
  }
  const q = quality === "high" ? "high" : "low";
  const a = SIZES[q][aspect] ? aspect : "9:16";
  const [width, height] = SIZES[q][a];
  const dur = Math.min(8, Math.max(2, Number(duration) || 5));

  let imgPart = null;
  if (typeof image === "string" && image.startsWith("data:image/")) {
    const m = image.match(/^data:(image\/[a-z+]+);base64,(.+)$/i);
    if (!m) return res.status(400).json({ ok: false, message: "फोटो पढ्न सकिएन।" });
    imgPart = handle_file(new Blob([Buffer.from(m[2], "base64")], { type: m[1] }));
  }

  busy = true;
  try {
    const client = await getClient();
    const ep = await pickEndpoint(client);
    const named = {
      input_image: imgPart,
      prompt: prompt.trim(),
      duration: dur,
      enhance_prompt: Boolean(enhance),
      seed: 42,
      randomize_seed: true,
      height,
      width
    };
    let result;
    try {
      result = await client.predict(ep, named);
    } catch (e1) {
      const msg = String((e1 && e1.message) || "");
      if (!/parameter|argument|missing|unexpected/i.test(msg)) throw e1;
      result = await client.predict(ep, [imgPart, prompt.trim(), dur, Boolean(enhance), 42, true, height, width]);
    }
    const url = findVideoUrl(result && result.data);
    if (!url) throw new Error("भिडियोको लिंक आएन");
    const r = await fetch(url, { headers: { Authorization: "Bearer " + HF_TOKEN } });
    if (!r.ok) throw new Error("भिडियो डाउनलोड भएन (" + r.status + ")");
    const buf = Buffer.from(await r.arrayBuffer());
    res.set({ "Content-Type": "video/mp4", "Cache-Control": "no-store" });
    res.send(buf);
  } catch (e) {
    console.error("video error:", e);
    res.status(502).json({ ok: false, message: friendlyError(e) });
  } finally {
    busy = false;
  }
});

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "index.html")));
app.listen(PORT, "0.0.0.0", () => console.log(`SAGAR AI VIDEO STUDIO running on ${PORT}`));
