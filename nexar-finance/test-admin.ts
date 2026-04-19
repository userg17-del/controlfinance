import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import firebaseConfig from './firebase-applet-config.json' assert { type: 'json' };

const app = initializeApp({
  projectId: firebaseConfig.projectId,
});

const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

async function test() {
  try {
    const usersSnap = await db.collection('users').get();
    console.log('users:', usersSnap.size);
  } catch (e) {
    console.error('Error:', e);
  }
}

test();
