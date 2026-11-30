// [remix] "Preview as": show the overlays with a contact's name and images (the contacts come from the Personalize window).
import { usePersonalization } from '@cinegen/hooks/use-personalization';

export function PreviewAsSelect() {
  const { contacts, activeId, selectContact } = usePersonalization();
  if (!contacts.length) return null;
  return (
    <select
      aria-label="Preview as"
      title="Preview as: show the overlays with this contact's name and images"
      value={activeId ?? ''}
      onChange={(e) => selectContact(e.target.value || null)}
      style={{ marginLeft: 12, maxWidth: 180, background: 'transparent', color: 'inherit', border: '1px solid var(--border-medium, rgba(255,255,255,.18))', borderRadius: 6, fontSize: 11, padding: '2px 6px' }}
    >
      <option value="">Preview as…</option>
      {contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
}
