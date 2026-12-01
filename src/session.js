import { respond, parseRoster, audit } from "./coach.js";
import { compareSlot } from "./comparison.js";
export const empty = () => ({ team: null, messages: [], feedback: null });
export function transition(state, action, data) {
  let question, reply;
  if (action === "chat") {
    question = data.question;
    if (
      typeof question !== "string" ||
      !question.trim() ||
      question.length > 1200
    )
      throw Error("Enter a question under 1,200 characters.");
    reply = respond(question, state.team, state.messages.at(-1)?.reply.kind);
  } else if (action === "confirm") {
    if (
      !["ESPN", "Yahoo", "Sleeper", "Other", "Practice"].includes(
        data.platform,
      ) ||
      !["PPR", "Half-PPR", "Standard", "Unknown"].includes(data.scoring)
    )
      throw Error("Select a listed platform and scoring format.");
    if (typeof data.raw !== "string" || data.raw.length > 8000)
      throw Error("Roster text must be under 8,000 characters.");
    const players = parseRoster(data.raw);
    state.team = {
      players,
      platform: data.platform,
      scoring: data.scoring,
      updated: new Date().toISOString(),
    };
    question = "Confirm reviewed roster";
    reply = audit(state.team);
  } else if (action === "compare") {
    reply = compareSlot(state.team, data);
    state.goal = data.goal;
    question = "Compare one open lineup slot";
  } else if (action === "feedback") {
    if (!["Useful", "Needs work"].includes(data.value))
      throw Error("Choose a feedback option.");
    state.feedback = data.value;
    return state;
  } else throw Error("Unknown action.");
  state.messages = [...state.messages, { question, reply }].slice(-24);
  return state;
}
