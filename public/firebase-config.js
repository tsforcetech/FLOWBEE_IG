// Firebase web app config (public identifiers, safe to commit; access is enforced by Firestore rules + Auth).
// Set to null to force DEMO MODE. Any page can also be opened in demo mode with ?demo=1
export const firebaseConfig = {
  apiKey: 'AIzaSyCPtECpfPX2Yxk9eMTyYirs-rapWlJJ2Pc',
  authDomain: 'flowbeeig.firebaseapp.com',
  projectId: 'flowbeeig',
  storageBucket: 'flowbeeig.firebasestorage.app',
  messagingSenderId: '435085636776',
  appId: '1:435085636776:web:f3354828788da750fbbe9d',
};

// Public HTTPS address of the flowbee server (Instagram connect, webhook, media). Example: 'https://api.flowbee.io'
// Leave empty until the server is running; the app still works, only Instagram features show a message.
export const apiUrl = '';
