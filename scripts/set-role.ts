/**
 * CLI script to assign or revoke Firebase Auth custom role claims for FoT Smart Canteen.
 * Usage:
 *   npx tsx scripts/set-role.ts --email admin@cmb.ac.lk --role SUPER_ADMIN
 *   npx tsx scripts/set-role.ts --email staff@cmb.ac.lk --role STAFF --name "Kasun Perera"
 *   npx tsx scripts/set-role.ts --email user@cmb.ac.lk --revoke
 */
import 'dotenv/config';
import { adminAuth, adminDb } from '../src/server/firebaseAdmin.ts';
import type { Role } from '../src/shared/types.ts';

function parseArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
}

async function main() {
  const positional = process.argv
    .slice(2)
    .filter((a, i, arr) => !a.startsWith('--') && (i === 0 || !arr[i - 1].startsWith('--')));

  const email = (parseArg('--email') || positional[0])?.trim().toLowerCase();
  const role = (parseArg('--role') || positional[1])?.trim().toUpperCase() as Role | undefined;
  const fullName = (parseArg('--name') || positional[2])?.trim() || 'Canteen Administrator';
  const revoke = process.argv.includes('--revoke');

  if (!email) {
    console.error('Usage: npx tsx scripts/set-role.ts --email <email> --role <STAFF|MANAGER|SUPER_ADMIN> [--name "Full Name"] [--revoke]');
    process.exit(1);
  }

  let user;
  try {
    user = await adminAuth.getUserByEmail(email);
  } catch {
    if (revoke) {
      console.error(`No Firebase Auth user found for ${email}`);
      process.exit(1);
    }
    user = await adminAuth.createUser({
      email,
      displayName: fullName,
      emailVerified: true,
    });
    console.log(`Created new Firebase Auth user for ${email} (uid=${user.uid}). Generate password reset via /admin/staff or Firebase Console.`);
  }

  if (revoke) {
    await adminAuth.setCustomUserClaims(user.uid, {});
    await adminDb.collection('users').doc(user.uid).set(
      {
        role: 'STUDENT',
        isDisabled: true,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    console.log(`Revoked admin role claim for ${email}.`);
    return;
  }

  if (!role || !['STUDENT', 'STAFF', 'MANAGER', 'SUPER_ADMIN'].includes(role)) {
    console.error('Invalid --role. Must be STUDENT, STAFF, MANAGER, or SUPER_ADMIN.');
    process.exit(1);
  }

  await adminAuth.setCustomUserClaims(user.uid, { role });
  const now = new Date().toISOString();
  await adminDb.collection('users').doc(user.uid).set(
    {
      uid: user.uid,
      email,
      fullName,
      displayName: fullName,
      role,
      status: 'APPROVED',
      isDisabled: false,
      createdAt: now,
      updatedAt: now,
      approvedAt: now,
      approvedBy: 'cli-script',
    },
    { merge: true }
  );

  console.log(`Assigned role ${role} to ${email} (uid=${user.uid}).`);
}

main().catch((err) => {
  console.error('set-role failed:', err);
  process.exit(1);
});
