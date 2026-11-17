import { DOC_TITLE, PASSAGE } from '../data/passage';

export function Paper({ compact = false }: { compact?: boolean }) {
  const title = DOC_TITLE.split(' · ')[1] ?? DOC_TITLE;

  return (
    <div className={`paper${compact ? ' paper-compact' : ''}`}>
      <div className="paper-head">
        <span>English · Book 2</span>
        <span>Unit 3</span>
      </div>
      <h3>{title}</h3>
      {PASSAGE.map((sentence) => (
        <p key={sentence.id}>{sentence.en}</p>
      ))}
      <div className="page-num">42</div>
    </div>
  );
}
