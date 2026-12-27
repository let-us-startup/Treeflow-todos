// Makes a big video smaller, in a worker of its own so the app stays quick. Loaded only when a video needs it.
//   in:  { file, bitrate, fps, side }    side: the longest the short side may be
//   out: { pct } while it works, then { blob } or { why }
import { BlobSource, BufferTarget, Conversion, Input, MATROSKA, MP4, Mp4OutputFormat, Output, QTFF, Quality, WEBM } from "mediabunny";

self.onmessage = async ({ data: { file, bitrate, fps, side } }) => {
  try {
    const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] }), output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
    const job = await Conversion.init({
      input, output, tracks: "all",
      video: async (track) => {
        const w = await track.getDisplayWidth(), h = await track.getDisplayHeight(), k = Math.min(1, side / Math.min(w, h)), even = (x) => Math.max(2, Math.round(x * k / 2) * 2);
        return { codec: "avc", width: even(w), height: even(h), fit: "fill", frameRate: fps, quality: new Quality({ bitrate }), keyFrameInterval: 3, forceTranscode: true }; // (H.264 plays everywhere)
      },
    });
    // Nothing may get lost: a sound track this browser can't handle means it stays as it is
    if (!job.isValid || job.discardedTracks.length) { self.postMessage({ why: "tracks " + job.discardedTracks.map((d) => d.reason).join() }); return; }
    let last = -1;
    job.onProgress = (p) => { const pct = Math.floor(p * 100); if (pct !== last) self.postMessage({ pct: (last = pct) }); };
    await job.execute();
    self.postMessage({ blob: new Blob([output.target.buffer], { type: "video/mp4" }) });
  } catch (err) { self.postMessage({ why: String(err && err.message || err) }); }
};
