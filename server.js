import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import rateLimit from "express-rate-limit";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "2mb" }));
app.use("/api/", rateLimit({ windowMs: 60_000, limit: 20 }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/status", (_req, res) => {
  res.json({
    app: "SAGAR AI VIDEO STUDIO",
    server: "online",
    engineConnected: false,
    message: "Website backend is running. Connect a licensed AI video provider to generate videos."
  });
});

app.post("/api/video", (req, res) => {
  const { prompt, type, ratio, quality, duration, language } = req.body || {};
  if (typeof prompt !== "string" || prompt.trim().length < 3) {
    return res.status(400).json({ ok: false, message: "कम्तीमा ३ अक्षरको भिडियो आइडिया लेख्नुहोस्।" });
  }
  // Safe placeholder: no fake generation and no API keys exposed to the browser.
  return res.status(501).json({
    ok: false,
    engineConnected: false,
    received: { type, ratio, quality, duration, language },
    message: "तपाईंको भिडियो निर्देशन सुरक्षित रूपमा प्राप्त भयो। वास्तविक भिडियो बनाउन AI video provider/model को backend adapter र API access जोड्न बाँकी छ।"
  });
});

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, "0.0.0.0", () => console.log(`SAGAR AI VIDEO STUDIO running on ${PORT}`));
