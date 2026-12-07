import React, { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon.jsx";

export function ComposerTools({
  busy,
  offline,
  readImage,
  onImport,
  onDictate,
}) {
  const image = useRef(null),
    file = useRef(null),
    recognition = useRef(null),
    mounted = useRef(false);
  const [menu, setMenu] = useState(false),
    [message, setMessage] = useState(""),
    [reading, setReading] = useState(false),
    [listening, setListening] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      recognition.current?.abort();
    };
  }, []);
  async function attach(event, isImage) {
    const selected = event.target.files[0];
    event.target.value = "";
    if (!selected) return;
    setReading(true);
    setMessage("Reading roster…");
    try {
      let raw;
      if (isImage) {
        if (
          !["image/png", "image/jpeg"].includes(selected.type) ||
          selected.size > 2097152
        )
          throw Error("Choose a PNG or JPEG roster screenshot under 2 MB.");
        raw = await readImage(selected);
      } else {
        if (!/\.(txt|tsv)$/i.test(selected.name) || selected.size > 32000)
          throw Error(
            "Choose a .txt or .tsv roster file with up to 8,000 characters.",
          );
        raw = (await selected.text())
          .replace(/^\uFEFF/, "")
          .replace(/\t/g, " | ");
      }
      if (!raw.trim() || raw.length > 8000)
        throw Error(
          "Choose a roster with 1 to 8,000 characters of readable text.",
        );
      if (mounted.current) {
        setMessage("");
        setMenu(false);
        onImport(raw);
      }
    } catch (error) {
      if (mounted.current) setMessage(error.message);
    } finally {
      if (mounted.current) setReading(false);
    }
  }
  function dictate() {
    setMenu(false);
    if (recognition.current) {
      recognition.current.stop();
      return;
    }
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech) {
      setMessage(
        "Browser dictation is unavailable here. Use your keyboard’s microphone or type your question.",
      );
      return;
    }
    const speech = new Speech();
    recognition.current = speech;
    speech.lang = document.documentElement.lang || "en";
    speech.onresult = (event) => {
      if (mounted.current)
        onDictate(event.results[event.resultIndex][0].transcript);
    };
    speech.onerror = (event) => {
      if (mounted.current)
        setMessage(
          event.error === "not-allowed"
            ? "Microphone access was denied. Enable it in browser settings to dictate."
            : "Dictation stopped. Try again or type your question.",
        );
    };
    speech.onend = () => {
      recognition.current = null;
      if (mounted.current) setListening(false);
    };
    try {
      speech.start();
      setMessage("");
      setListening(true);
    } catch {
      recognition.current = null;
      setMessage(
        "Could not start dictation. Check browser microphone permissions.",
      );
    }
  }
  return (
    <>
      <div className="composerTools">
        {!offline && (
          <button
            type="button"
            title="Upload roster image"
            aria-label="Upload roster image"
            disabled={busy || reading}
            onClick={() => image.current.click()}
          >
            <Icon name="image" />
          </button>
        )}
        <button
          type="button"
          aria-label="Roster file options"
          aria-expanded={menu}
          title="Roster files"
          disabled={busy || reading}
          onClick={() => setMenu(!menu)}
        >
          <Icon name="file" />
        </button>
        <button
          type="button"
          aria-label={listening ? "Stop dictation" : "Dictate question"}
          aria-pressed={listening}
          title="Dictate question"
          disabled={busy || reading}
          onClick={dictate}
        >
          <Icon name="mic" />
        </button>
      </div>
      <input
        ref={image}
        type="file"
        hidden
        aria-label="Choose roster image"
        accept="image/png,image/jpeg"
        onChange={(event) => attach(event, true)}
      />
      <input
        ref={file}
        type="file"
        hidden
        aria-label="Choose roster text file"
        accept=".txt,.tsv"
        onChange={(event) => attach(event, false)}
      />
      {menu && (
        <div className="composerMenu">
          <button type="button" onClick={() => file.current.click()}>
            Upload .txt or .tsv
          </button>
          <button
            type="button"
            aria-label="Import roster"
            onClick={() => {
              setMenu(false);
              onImport(null);
            }}
          >
            Enter or paste roster
          </button>
        </div>
      )}
      {(message || listening) && (
        <small className="toolStatus" role="status">
          {message || "Listening…"}
        </small>
      )}
    </>
  );
}
