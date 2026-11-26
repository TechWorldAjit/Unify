export function Avatar({ user, size = 40, online = false }) {
  const name = user?.fullName || 'User';
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <span className="avatar-wrap" style={{ inlineSize: size, blockSize: size }}>
      {user?.avatarUrl ? (
        <img
          src={user.avatarUrl}
          alt={name}
          className="avatar"
          style={{ inlineSize: size, blockSize: size }}
        />
      ) : (
        <span
          className="avatar"
          aria-hidden="true"
          style={{ inlineSize: size, blockSize: size, fontSize: Math.max(12, Math.round(size * 0.36)) }}
        >
          {initials || 'U'}
        </span>
      )}
      {online && <span className="online-dot" aria-label="Online" />}
    </span>
  );
}
