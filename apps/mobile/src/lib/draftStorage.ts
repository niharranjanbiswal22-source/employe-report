import AsyncStorage from '@react-native-async-storage/async-storage';

const DRAFT_KEY_PREFIX = 'employe_report_local_draft_v1_';

export async function saveLocalDraft(userId: string, draft: Record<string, unknown>): Promise<void> {
  await AsyncStorage.setItem(
    `${DRAFT_KEY_PREFIX}${userId}`,
    JSON.stringify({ ...draft, savedAt: new Date().toISOString() })
  );
}

export async function loadLocalDraft(userId: string): Promise<Record<string, unknown> | null> {
  const raw = await AsyncStorage.getItem(`${DRAFT_KEY_PREFIX}${userId}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function clearLocalDraft(userId: string): Promise<void> {
  await AsyncStorage.removeItem(`${DRAFT_KEY_PREFIX}${userId}`);
}
