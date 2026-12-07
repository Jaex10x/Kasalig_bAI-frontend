import { useCallback, useState } from 'react';
import useAuth from '../context/useAuth';
import { LEARNING_ENDPOINTS } from '../services/learningApi';
import { reportError } from '../store/learningStore';

/** Whether a resource is a file uploaded to the library (fetched with the login token). */
export const isUploaded = (resource) => Boolean(resource?.file);

/** Whether a student can open a resource at all: an uploaded file or a web link. */
export const canOpen = (resource) => Boolean(resource && (resource.file || resource.url));

/** "PDF", "Word", "PowerPoint" or "Text" for an uploaded file (older uploads are all PDFs). */
export const fileFormat = (resource) => resource?.file?.format ?? 'PDF';

/** Whether an uploaded file shows in a browser tab (PDF, text); Word and PowerPoint files download. */
export const isViewable = (resource) => resource?.file?.viewable ?? ['PDF', 'Text'].includes(fileFormat(resource));

/** How long a teacher's new material is marked "New" for students. */
const NEW_FOR_MS = 7 * 24 * 60 * 60 * 1000;

/** Whether a teacher added the material in the last week. */
export const isNewMaterial = (resource, now = Date.now()) => Boolean(resource?.addedAt) && now - resource.addedAt < NEW_FOR_MS;

/** What clicking a material does: "Open" (PDF, text, link) or "Download" (Word, PowerPoint). */
export const materialAction = (resource) => (isUploaded(resource) && !isViewable(resource) ? 'Download' : 'Open');

const OPEN_LABELS ={ PDF: 'Open PDF', Text: 'Open notes', Word: 'Download Word file', PowerPoint: 'Download slides' };

/** The button text for a material: "Open PDF", "Download slides", or "Open" for a link. */
export const openLabel = (resource) => (isUploaded(resource) ? OPEN_LABELS[fileFormat(resource)] ?? 'Open file' : 'Open');

/** Screen-reader hint after a material's title: what it is and what clicking does. */
export const openHint = (resource) =>
  isUploaded(resource)
    ? ` (${fileFormat(resource)}, ${isViewable(resource) ? 'opens in a new tab' : 'downloads the file'})`
    : ' (opens in a new tab)';

/** "2.4 MB", "830 KB". */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** "PDF · 12 pages · 2.4 MB" / "PowerPoint · 30 slides · 5.1 MB" for an uploaded file, else the type. */
export function resourceMeta(resource) {
  if (!resource) return '';
  const f = resource.file;
  if (!f) return resource.type ?? '';
  const format = fileFormat(resource);
  const unit = format === 'PowerPoint' ? 'slide' : 'page';
  return [format, f.pages ? `${f.pages} ${unit}${f.pages === 1 ? '' : 's'}` : null, formatBytes(f.size)].filter(Boolean).join(' · ');
}

/** Why Kasalig AI cannot read an uploaded file, for the badge on the teacher's list. */
export function unreadableReason(resource) {
  const name = resource?.file?.name ?? '';
  if (/\.(doc|ppt)$/i.test(name)) return 'Old Office format · AI cannot read it';
  if (fileFormat(resource) === 'PDF') return 'Scanned PDF · AI cannot read it';
  return 'No text found · AI cannot read it';
}

/**
 * Opens a resource. A link opens in a new tab; an uploaded file is fetched with the login token
 * (the API never serves files without it): a PDF or text file is shown in a new tab from a
 * temporary blob URL, a Word or PowerPoint file is downloaded.
 *
 * returns { open(resource), opening: id of the file being fetched, or null }
 */
export default function useOpenResource() {
  const { authBlob, isPreview } = useAuth();
  const [opening, setOpening] = useState(null);

  const open = useCallback(
    async (resource) => {
      if (!resource) return;
      if (!resource.file) {
        if (resource.url) window.open(resource.url, '_blank', 'noopener,noreferrer');
        return;
      }
      if (isPreview) {
        reportError('Uploaded files open from the Kasalig bAI server, which preview mode does not use.');
        return;
      }
      const viewable = isViewable(resource);
      // Open the tab now, while the click still counts, so the browser does not block it.
      const tab = viewable ? window.open('', '_blank') : null;
      setOpening(resource.id);
      try {
        const raw = await authBlob(LEARNING_ENDPOINTS.resourceFile(resource.id));
        // The server sends the right type; keep a fallback in case a proxy dropped it.
        const blob = raw.type ? raw : new Blob([raw], { type: resource.file.contentType ?? 'application/pdf' });
        const url = URL.createObjectURL(blob);
        if (tab && !tab.closed) {
          tab.opener = null;
          tab.location.href = url;
        } else {
          // A Word/PowerPoint file, or pop-ups are blocked: download it.
          const a = document.createElement('a');
          a.href = url;
          a.download = resource.file.name || resource.title;
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } catch (err) {
        tab?.close();
        reportError(`Could not open “${resource.title}”: ${err?.message ?? 'the server did not answer.'}`);
      } finally {
        setOpening(null);
      }
    },
    [authBlob, isPreview]
  );

  return { open, opening };
}
