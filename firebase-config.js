/* ==========================================
   Firebase Configuration & Initialization
   ==========================================
   Replace the placeholder configuration below with your
   actual Firebase project settings from the Firebase Console:
   https://console.firebase.google.com/
*/

const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId: "YOUR_APP_ID"
};

let db = null;
let auth = null;
let isFirebaseEnabled = false;

function initFirebase() {
  // Check if configuration has been updated by user
  if (typeof firebase !== 'undefined' && firebaseConfig.apiKey !== "YOUR_API_KEY") {
    try {
      firebase.initializeApp(firebaseConfig);
      auth = firebase.auth();
      db = firebase.firestore();
      isFirebaseEnabled = true;
      console.log("Firebase Backend successfully initialized.");
    } catch (error) {
      console.error("Firebase initialization failed:", error);
      isFirebaseEnabled = false;
    }
  } else {
    console.warn("Firebase config not set or script not loaded. Falling back to LocalStorage mode.");
  }
}
