import { describe, expect, it } from "vitest";
import {
  compactAudioWaveform,
  selectSupportedAudioMimeType,
} from "@/modules/messaging/voice-recorder";
import {
  MAX_AUDIO_WAVEFORM_BARS,
  normalizeChatAudioMimeType,
} from "@/modules/messaging/messaging-schemas";

describe("voice-recorder", () => {
  it("selects compatible audio MIME types across Chrome, Firefox, Safari, and Android WebView", () => {
    // Chrome / Android WebView: prefere webm/opus
    expect(
      selectSupportedAudioMimeType(
        (mime) => mime === "audio/webm;codecs=opus" || mime === "audio/mp4",
      ),
    ).toBe("audio/webm;codecs=opus");

    // Safari / WebKit: fallback para mp4/aac quando webm não é suportado
    expect(
      selectSupportedAudioMimeType(
        (mime) => mime === "audio/mp4;codecs=mp4a.40.2" || mime === "audio/mp4",
      ),
    ).toBe("audio/mp4;codecs=mp4a.40.2");

    // Firefox legado: ogg/opus
    expect(
      selectSupportedAudioMimeType((mime) => mime === "audio/ogg;codecs=opus"),
    ).toBe("audio/ogg;codecs=opus");

    // Nenhum suportado ou exceção no WebView
    expect(
      selectSupportedAudioMimeType(() => {
        throw new Error("unsupported");
      }),
    ).toBeNull();
  });

  it("normalizes codec-qualified audio MIME types for Storage allowlist", () => {
    expect(normalizeChatAudioMimeType("audio/webm;codecs=opus")).toBe(
      "audio/webm",
    );
    expect(normalizeChatAudioMimeType("audio/mp4;codecs=mp4a.40.2")).toBe(
      "audio/mp4",
    );
    expect(normalizeChatAudioMimeType("audio/x-m4a")).toBe("audio/mp4");
    expect(normalizeChatAudioMimeType("audio/ogg;codecs=opus")).toBe(
      "audio/ogg",
    );
    expect(normalizeChatAudioMimeType("audio/x-wav")).toBe("audio/wav");
    expect(normalizeChatAudioMimeType("application/octet-stream")).toBeNull();
  });

  it("compacts raw amplitude samples into bounded waveform bars", () => {
    const empty = compactAudioWaveform([], 24);
    expect(empty).toHaveLength(24);
    expect(empty.every((v) => v >= 8 && v <= 100)).toBe(true);

    const longSamples = Array.from({ length: 160 }, (_, idx) => (idx * 7) % 120);
    const compacted = compactAudioWaveform(longSamples, MAX_AUDIO_WAVEFORM_BARS);
    expect(compacted).toHaveLength(MAX_AUDIO_WAVEFORM_BARS);
    expect(compacted.every((v) => Number.isInteger(v) && v >= 8 && v <= 100)).toBe(
      true,
    );
  });
});
