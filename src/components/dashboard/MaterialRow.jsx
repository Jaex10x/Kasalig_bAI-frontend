import { formatDate } from '../../hooks/dashboardHooks';
import { fileFormat, isNewMaterial, isUploaded, isViewable, materialAction, resourceMeta } from '../../hooks/useOpenResource';
import { competencyById } from '../../data/curriculum';
import { BookIcon, DocIcon, LayersIcon, LinkIcon, PencilIcon, PlayIcon } from './DashIcons';

const LINK_ICONS = { Video: PlayIcon, PDF: BookIcon, Worksheet: PencilIcon, Link: LinkIcon };
const FILE_ICONS = { PowerPoint: LayersIcon };

/**
 * One teacher material in a student list: icon, title, what it is, the teacher's note, and a
 * button that opens it (or downloads a Word/PowerPoint file). `open`/`opening` come from
 * useOpenResource.
 */
export default function MaterialRow({ resource: r, open, opening, showTopic = null }) {
  const uploaded = isUploaded(r);
  const Icon = uploaded ? FILE_ICONS[fileFormat(r)] ?? DocIcon : LINK_ICONS[r.type] ?? LinkIcon;
  const busy = opening === r.id;
  const action = materialAction(r);
  const competency = r.competencyId ? competencyById(r.competencyId)?.code : null;

  return (
    <li>
      <button
        type="button"
        className="kd-res-item is-link kd-material-btn"
        onClick={() => open(r)}
        disabled={busy}
        title={uploaded && !isViewable(r) ? 'Downloads the file' : 'Opens in a new tab'}
      >
        <span className="kd-material-icon" aria-hidden="true">
          <Icon size={16} />
        </span>
        <span>
          <strong>
            {busy ? `${action === 'Download' ? 'Downloading' : 'Opening'} ${r.title}…` : r.title}
            {isNewMaterial(r) && <span className="kd-res-badge is-new">New</span>}
          </strong>
          <small>
            {[showTopic, resourceMeta(r), competency, r.addedAt ? `added ${formatDate(r.addedAt)}` : null].filter(Boolean).join(' · ')}
          </small>
          {r.note && <small className="kd-material-note">“{r.note}”</small>}
        </span>
        <span className="kd-material-action">{action}</span>
      </button>
    </li>
  );
}
