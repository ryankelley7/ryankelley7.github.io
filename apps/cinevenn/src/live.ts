import type { Setup } from "./config";

// The live addresses. All of this is public by design and safe to commit: the API checks who is asking,
// and firestore.rules keeps browsers out of the database. The Firebase part is the web app's config from
// the Firebase console (Project settings, General, Your apps). The TMDB token never goes here.
//
// While any of it is empty, a production build says that CineVenn isn't open yet and offers no sign-in.
export const live: Setup = {
  api: "https://cinevenn-api-977005660300.us-east1.run.app",
  firebase: {
    apiKey: "AIzaSyAeYimItITYOLWP80LOJ7nm480bU2TXcDw",
    authDomain: "cinevenn-ffe1e.firebaseapp.com",
    projectId: "cinevenn-ffe1e",
    appId: "1:977005660300:web:416c117a20ac58054f53a9",
  },
};
