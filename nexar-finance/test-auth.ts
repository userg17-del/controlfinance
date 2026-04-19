import * as adminModule from 'firebase-admin';
const admin = (adminModule as any).default || adminModule;
import firebaseConfig from './firebase-applet-config.json' assert { type: 'json' };

admin.initializeApp({
  projectId: firebaseConfig.projectId,
});

const auth = admin.auth();

async function test() {
  try {
    const users = await auth.listUsers();
    console.log('users:', users.users.length);
  } catch (e) {
    console.error('Error:', e);
  }
}

test();
