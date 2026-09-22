import { useState } from 'react';

export function factionLogoUrl(factionId: string, logoId: string) {
  return `/api/factions/${factionId}/logo/${logoId}/file`;
}

export function FactionLogo({ id, name, logo }: { id: string; name: string; logo: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  return logo && failed !== logo ? (
    <img
      className="faction-logo-image"
      src={factionLogoUrl(id, logo)}
      alt={`Fraktionslogo ${name}`}
      loading="lazy"
      onError={() => setFailed(logo)}
    />
  ) : (
    <div className="card-emblem">
      <span>
        {name
          .split(' ')
          .map((part) => part[0])
          .slice(0, 3)
          .join('')}
      </span>
    </div>
  );
}
