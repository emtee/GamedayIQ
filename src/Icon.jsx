import React from "react";

const paths = {
  bell: "M5 16c2-2 2-4 2-7a5 5 0 0 1 10 0c0 3 0 5 2 7l1 1H4z M10 20a2 2 0 0 0 4 0",
  thumbUp:
    "M3 10h4v11H3z M7 11l5-7c1-2 3-1 3 1l-1 4h5a2 2 0 0 1 2 2l-2 8a2 2 0 0 1-2 2h-6l-4-2z",
  compare: "M3 7h16l-4-4m4 4-4 4M21 17H5l4-4m-4 4 4 4",
  moon: "M20 14a8 8 0 0 1-10-10A8.5 8.5 0 1 0 20 14z",
  sun: "M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0z M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  device: "M3 4h18v13H3z M12 17v4m-4 0h8",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  trash: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  home: "m3 10 9-7 9 7-2 10H5z M9 16h6",
  right: "M4 12h15 M14 7l5 5-5 5",
  session: "M15 8a3 3 0 1 1-6 0 3 3 0 1 1 6 0z M4 20a8 8 0 0 1 16 0",
  close: "m6 6 12 12M18 6 6 18",
  flag: "M5 21V4c4-3 9 3 14 0v10c-5 3-10-3-14 0",
  news: "M4 4h16v16H4z M7 8h10 M7 12h4 M7 16h4 M14 12h3v4h-3z",
  menu: "M4 6h16M4 12h16M4 18h16",
  chat: "M20 14a3 3 0 0 1-3 3H9l-5 4V6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3z M8 8h8 M8 12h5",
  image:
    "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M3 16l5-5 4 4 3-3 6 6 M16 7h.01",
  file: "M6 3h8l5 5v13H6z M14 3v6h5 M9 13h7 M9 17h5",
  mic: "M9 6a3 3 0 1 1 6 0v6a3 3 0 0 1-6 0z M5 11v1a7 7 0 0 0 14 0v-1 M12 19v3 M9 22h6",
  send: "M3 10 21 3l-6 18-4-7-8-4z M11 14 21 3",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0z M15 15l6 6",
};
export function Icon({ name }) {
  return (
    <svg
      className="uiIcon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path
        d={name === "thumbDown" ? paths.thumbUp : paths[name]}
        transform={name === "thumbDown" ? "rotate(180 12 12)" : undefined}
      />
    </svg>
  );
}
