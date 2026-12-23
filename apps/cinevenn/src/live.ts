import type { Setup } from "./config";

// The live addresses. All of this is public by design and safe to commit: the API checks who is asking,
// and firestore.rules keeps browsers out of the database. The Firebase part is the web app's config from
// the Firebase console (Project settings, General, Your apps). The TMDB token never goes here.
//
// While any of it is empty, a production build says that CineVenn isn't open yet and offers no sign-in.
export const live: Setup = {
  api: "",
  firebase: { apiKey: "", authDomain: "", projectId: "", appId: "" },
};
