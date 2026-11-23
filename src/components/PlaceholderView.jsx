// Empty section shell for areas that haven't been built yet (Music, Fitness).
export default function PlaceholderView({ title, group }) {
  return (
    <div className="placeholder-view">
      <span className="placeholder-group">{group}</span>
      <h2>{title}</h2>
      <p>Nothing here yet.</p>
    </div>
  );
}
