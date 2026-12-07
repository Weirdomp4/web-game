import type { ItemId } from '../game/types';
import { ITEMS, isFurn } from '../game/items';
import leafLogoUrl from '../assets/ui/leaf_logo.png';

const OUT = '#3a2416';

export function LeafLogo({ size = 54 }: { size?: number }) {
  return (
    <img
      src={leafLogoUrl}
      alt="Лист"
      width={size}
      height={size}
      draggable={false}
      style={{ width: size, height: size, objectFit: 'contain' }}
    />
  );
}

export function EnvelopeIcon({ size = 36, read = false, hasGift = false }: { size?: number; read?: boolean; hasGift?: boolean }) {
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 48 48">
        <rect x="6" y="13" width="36" height="25" rx="3" fill={read ? '#ffe5ea' : '#ffc8d6'} stroke="#9e2f4c" strokeWidth="2.5" />
        <path d={read ? 'M6 15 L24 4 L42 15' : 'M6 15 L24 27 L42 15'} fill={read ? '#fff4a8' : '#ffaec2'} stroke="#9e2f4c" strokeWidth="2.4" strokeLinejoin="round" />
        {!read && <circle cx="24" cy="24" r="3.4" fill="#ffe45c" stroke="#7a4c14" strokeWidth="1.5" />}
      </svg>
      {hasGift && (
        <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" className="absolute -right-1 -bottom-0.5 drop-shadow">
          <rect x="3" y="7" width="18" height="14" rx="2" fill="#fffdf8" stroke="#6c1c24" strokeWidth="1.8" />
          <rect x="10" y="7" width="4" height="14" fill="#e22434" />
          <rect x="3" y="12" width="18" height="3.5" fill="#e22434" />
          <circle cx="9" cy="6" r="2.6" fill="#e22434" stroke="#6c1c24" strokeWidth="1.2" />
          <circle cx="15" cy="6" r="2.6" fill="#e22434" stroke="#6c1c24" strokeWidth="1.2" />
        </svg>
      )}
    </div>
  );
}

export function ItemIcon({ id, size = 38 }: { id: ItemId; size?: number }) {
  const p = { width: size, height: size, viewBox: '0 0 48 48' };

  // Мебель в карманах AC:GC отображается фирменным зелёным листиком (как в hi_inv_sub.jpg!)
  // Для гироидов добавим маленькую точку-индикатор цвета
  if (isFurn(id)) {
    return (
      <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
        <img src={leafLogoUrl} alt={ITEMS[id].name} draggable={false} style={{ width: size * 0.94, height: size * 0.94, objectFit: 'contain' }} />
        {id.startsWith('gyroid') && (
          <span
            className="absolute right-0 top-0 w-3 h-3 rounded-full border-[1.5px] border-white shadow"
            style={{ background: ITEMS[id].color }}
          />
        )}
      </div>
    );
  }

  switch (id) {
    case 'cherry':
      return (
        <svg {...p}>
          <path d="M16 32 C18 20, 24 14, 33 9 M32 32 C30 22, 31 15, 33 9" fill="none" stroke="#4d6822" strokeWidth="3" strokeLinecap="round" />
          <circle cx="16" cy="34" r="8.5" fill="#d81b2c" stroke={OUT} strokeWidth="2" />
          <circle cx="32" cy="34" r="8.5" fill="#e42d3e" stroke={OUT} strokeWidth="2" />
          <ellipse cx="13" cy="31" rx="2.5" ry="1.7" fill="#ffb8c0" />
          <ellipse cx="29" cy="31" rx="2.5" ry="1.7" fill="#ffb8c0" />
        </svg>
      );
    case 'apple':
      return (
        <svg {...p}>
          <path d="M24 15c-7-6-17-1-16 11 1 10 7 17 12 17 2 0 3-1 4-1s2 1 4 1c5 0 11-7 12-17 1-12-9-17-16-11z" fill="#e63e34" stroke={OUT} strokeWidth="2" />
          <path d="M24 15c0-4 1-7 4-9" fill="none" stroke="#5a3a22" strokeWidth="2.8" strokeLinecap="round" />
          <ellipse cx="30" cy="9" rx="5.5" ry="2.8" fill="#5ec24e" transform="rotate(-28 30 9)" />
          <ellipse cx="15" cy="24" rx="2.4" ry="4.5" fill="#fff" opacity=".45" />
        </svg>
      );
    case 'peach':
      return (
        <svg {...p}>
          <path d="M24 12c-10-4-17 4-16 14 1 9 8 16 16 16s15-7 16-16c1-10-6-18-16-14z" fill="#ff9e9e" stroke={OUT} strokeWidth="2" />
          <path d="M24 13c-2.5 7-2 19 0 28" fill="none" stroke="#e26674" strokeWidth="2.2" />
          <ellipse cx="31" cy="37" rx="6" ry="3" fill="#4cb848" stroke={OUT} strokeWidth="1.3" transform="rotate(-18 31 37)" />
          <ellipse cx="16" cy="22" rx="3" ry="5" fill="#fff6d4" opacity=".55" />
        </svg>
      );
    case 'pear':
      return (
        <svg {...p}>
          <path d="M24 10c-4 0-6 5-7 10-1 5-8 7-8 14 0 7 7 10 15 10s15-3 15-10c0-7-7-9-8-14-1-5-3-10-7-10z" fill="#cbd93a" stroke={OUT} strokeWidth="2" />
          <path d="M24 10c0-3 1-5 3-7" fill="none" stroke="#5a3a22" strokeWidth="2.6" strokeLinecap="round" />
          <ellipse cx="17" cy="30" rx="2.4" ry="4.5" fill="#fff" opacity=".45" />
        </svg>
      );
    case 'orange':
      return (
        <svg {...p}>
          <circle cx="24" cy="27" r="15" fill="#f79a26" stroke={OUT} strokeWidth="2" />
          <circle cx="19" cy="24" r="1.4" fill="#d87814" /><circle cx="27" cy="31" r="1.4" fill="#d87814" /><circle cx="22" cy="35" r="1.4" fill="#d87814" /><circle cx="30" cy="22" r="1.4" fill="#d87814" />
          <ellipse cx="29" cy="10" rx="6" ry="3" fill="#5ec24e" transform="rotate(-20 29 10)" />
          <ellipse cx="17" cy="21" rx="2.5" ry="4.5" fill="#fff" opacity=".4" />
        </svg>
      );

    // ---- Инструменты (как в hi_inv_sub.jpg!) ----
    case 'shovel':
      return (
        <svg {...p}>
          <path d="M35 8 L40 13 M37.5 10.5 L19 29" stroke="#c82e2e" strokeWidth="4.2" strokeLinecap="round" />
          <path d="M31 17 L19 29" stroke="#8a5a30" strokeWidth="4" strokeLinecap="round" />
          <path d="M19 29 L11 25 C8 32, 7 38, 9 41 C12 43, 19 41, 24 37 Z" fill="#b8c4d4" stroke={OUT} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M14 31 L12 37" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" opacity=".7" />
        </svg>
      );
    case 'rod':
      return (
        <svg {...p}>
          <path d="M10 40 C18 28, 28 16, 40 8" fill="none" stroke="#3662c8" strokeWidth="4" strokeLinecap="round" />
          <path d="M40 8 C41 20, 34 26, 26 26 C21 26, 18 30, 18 34" fill="none" stroke="#eef6ff" strokeWidth="2" />
          <circle cx="17" cy="34" r="4.5" fill="#e63038" stroke={OUT} strokeWidth="1.6" />
          <path d="M12.5 34 H21.5" stroke="#fff" strokeWidth="2.4" />
          <circle cx="15" cy="36" r="2.2" fill="#f5c63a" />
        </svg>
      );
    case 'net':
      return (
        <svg {...p}>
          <path d="M10 41 L26 23" stroke="#8a5a30" strokeWidth="4.2" strokeLinecap="round" />
          <ellipse cx="32" cy="17" rx="10" ry="7" transform="rotate(-42 32 17)" fill="#f0f5fc" stroke="#2c5ec8" strokeWidth="2.6" />
          <path d="M27 23 C33 32, 41 29, 41 18 C39 14, 34 11, 29 14" fill="#ffffff" stroke="#8da0bc" strokeWidth="1.8" opacity=".92" />
          <path d="M31 15 L36 25 M35 14 L39 22" stroke="#b0c0d8" strokeWidth="1.2" />
        </svg>
      );
    case 'axe':
      return (
        <svg {...p}>
          <path d="M11 40 L33 14" stroke="#965e30" strokeWidth="4.4" strokeLinecap="round" />
          <path d="M24 10 C32 8, 41 14, 42 26 C35 28, 28 26, 22 20 Z" fill="#64c8f0" stroke={OUT} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M37 15 C39 19, 39 23, 38 25" stroke="#dcf7ff" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'umbrella':
      return (
        <svg {...p}>
          <path d="M12 38 L34 14 C37 10, 33 6, 30 9" fill="none" stroke="#b82430" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M10 24 C16 14, 30 16, 34 30 L12 36 Z" fill="#e63040" stroke={OUT} strokeWidth="2" strokeLinejoin="round" />
          <circle cx="18" cy="24" r="2.2" fill="#ffe04a" /><circle cx="25" cy="26" r="2.2" fill="#ffe04a" /><circle cx="17" cy="31" r="1.8" fill="#ffe04a" />
        </svg>
      );
    case 'watering_can':
      return (
        <svg {...p}>
          <path d="M14 40 L14 22 C14 18, 18 16, 24 16 C30 16, 34 18, 34 22 L34 40 Z" fill="#4a9ad8" stroke={OUT} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M32 22 L42 14" stroke="#4a9ad8" strokeWidth="4.5" strokeLinecap="round" />
          <path d="M42 14 L46 11" stroke="#7ec8f0" strokeWidth="6" strokeLinecap="round" />
          <path d="M12 20 C8 20, 6 26, 11 29" fill="none" stroke="#3570a8" strokeWidth="3" strokeLinecap="round" />
          <path d="M18 22 L18 36" stroke="#9fdcff" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );

    // ---- Подарок, деньги, саженец, бумага, сорняк ----
    case 'present':
      return (
        <svg {...p}>
          <rect x="8" y="15" width="32" height="26" rx="3" fill="#fffdf6" stroke={OUT} strokeWidth="2.2" />
          <rect x="21" y="15" width="6" height="26" fill="#e22434" />
          <rect x="8" y="25" width="32" height="6" fill="#e22434" />
          <ellipse cx="18" cy="12" rx="6" ry="4" fill="#e22434" stroke={OUT} strokeWidth="1.8" transform="rotate(-18 18 12)" />
          <ellipse cx="30" cy="12" rx="6" ry="4" fill="#e22434" stroke={OUT} strokeWidth="1.8" transform="rotate(18 30 12)" />
        </svg>
      );
    case 'bells':
      return (
        <svg {...p}>
          <path d="M24 14c-9 0-15 7-15 15 0 8 6 14 15 14s15-6 15-14c0-8-6-15-15-15z" fill="#f4c442" stroke={OUT} strokeWidth="2.2" />
          <path d="M17 14h14l-3-7H20z" fill="#e2aa32" stroke={OUT} strokeWidth="2" />
          <rect x="16" y="12" width="16" height="4.5" rx="2" fill="#8a4c22" />
          <path d="M24 22 L26 27 L31 27 L27 30 L28.5 35 L24 32 L19.5 35 L21 30 L17 27 L22 27 Z" fill="#8a4c22" />
        </svg>
      );
    case 'coin':
      return (
        <svg {...p}>
          <circle cx="24" cy="24" r="16" fill="#f8d24a" stroke={OUT} strokeWidth="2.2" />
          <circle cx="24" cy="24" r="12" fill="none" stroke="#d8a820" strokeWidth="2" />
          <path d="M24 16 L26.4 21.4 L32 21.8 L27.8 25.6 L29.2 31 L24 28 L18.8 31 L20.2 25.6 L16 21.8 L21.6 21.4 Z" fill="#c8901a" />
          <path d="M14 14 C17 11, 21 10, 24 10" stroke="#fff2b8" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        </svg>
      );
    case 'stationery':
      return (
        <svg {...p}>
          <path d="M10 14 L34 10 L38 35 L14 39 Z" fill="#ffffff" stroke="#5c6480" strokeWidth="2" />
          <path d="M15 20 L31 17 M16 26 L32 23 M17 32 L28 30" stroke="#78a6dc" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'sapling':
      return (
        <svg {...p}>
          <rect x="13" y="27" width="22" height="14" rx="2" fill="#d8bc8e" stroke={OUT} strokeWidth="2" />
          <path d="M24 27 V14" stroke="#6b4826" strokeWidth="3.5" strokeLinecap="round" />
          <ellipse cx="17" cy="15" rx="7" ry="4.5" fill="#46b848" stroke={OUT} strokeWidth="1.6" transform="rotate(-25 17 15)" />
          <ellipse cx="31" cy="14" rx="7" ry="4.5" fill="#5cd058" stroke={OUT} strokeWidth="1.6" transform="rotate(25 31 14)" />
        </svg>
      );
    case 'weed':
      return (
        <svg {...p}>
          <ellipse cx="24" cy="40" rx="11" ry="4" fill="#2e2220" />
          <path d="M22 40 C20 29, 16 22, 10 15 C16 22, 19 30, 20 40Z" fill="#c66a32" stroke="#5c2812" strokeWidth="1.6" />
          <path d="M26 40 C28 30, 32 24, 38 17 C33 24, 30 31, 28 40Z" fill="#de8638" stroke="#5c2812" strokeWidth="1.6" />
          <path d="M24 40 C24 29, 25 20, 27 9 C22 20, 22 30, 22 40Z" fill="#e8b242" stroke="#5c2812" strokeWidth="1.6" />
        </svg>
      );

    // ---- Обои и полы (рулоны как в AC:GC!) ----
    case 'wall_library': case 'wall_concrete': case 'wall_brick':
      return (
        <svg {...p}>
          <rect x="10" y="9" width="26" height="30" rx="3" fill={ITEMS[id].color} stroke={OUT} strokeWidth="2.2" />
          <ellipse cx="14" cy="36" rx="5" ry="4" fill="#f2ead8" stroke={OUT} strokeWidth="1.8" />
          <path d="M15 16 H32 M15 23 H32 M15 30 H32" stroke="rgba(255,255,255,0.45)" strokeWidth="2" />
        </svg>
      );
    case 'floor_citrus': case 'floor_tatami': case 'floor_stone':
      return (
        <svg {...p}>
          <g transform="rotate(-35 24 24)">
            <rect x="6" y="16" width="36" height="16" rx="6" fill={ITEMS[id].color} stroke={OUT} strokeWidth="2.2" />
            <ellipse cx="38" cy="24" rx="4" ry="7.5" fill="#f2e6c8" stroke={OUT} strokeWidth="1.8" />
            <rect x="20" y="16" width="6" height="16" fill="#ffe25a" opacity=".85" />
          </g>
        </svg>
      );

    // ---- Рыбы (8 видов!) ----
    case 'fish_crawfish':
      return (
        <svg {...p}>
          <ellipse cx="24" cy="27" rx="7" ry="12" fill="#dc3228" stroke={OUT} strokeWidth="2" />
          <path d="M18 19 L11 11 L15 8 L21 15 M30 19 L37 11 L33 8 L27 15" fill="#e84034" stroke={OUT} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M19 38 L24 44 L29 38 Z" fill="#b8241c" stroke={OUT} strokeWidth="1.6" />
        </svg>
      );
    case 'fish_crucian': case 'fish_carp': case 'fish_bass': case 'fish_largebass':
    case 'fish_goldfish': case 'fish_redsnapper': case 'fish_barred': {
      const col = ITEMS[id].color;
      return (
        <svg {...p}>
          <path d="M35 24 L44 15 L42 24 L44 33 Z" fill={col} stroke={OUT} strokeWidth="1.8" strokeLinejoin="round" />
          <ellipse cx="22" cy="24" rx="15" ry="9.5" fill={col} stroke={OUT} strokeWidth="2.2" />
          <ellipse cx="22" cy="28" rx="11" ry="4" fill="#ffffff" opacity=".45" />
          {id === 'fish_barred' && (
            <path d="M16 15 V33 M22 14 V34 M28 16 V32" stroke="#1e222a" strokeWidth="3.2" />
          )}
          <circle cx="13" cy="22" r="2.6" fill="#fff" />
          <circle cx="12.4" cy="22" r="1.4" fill="#111" />
        </svg>
      );
    }

    // ---- Насекомые ----
    case 'bug_yellow': case 'bug_monarch':
      return (
        <svg {...p}>
          <ellipse cx="15" cy="19" rx="9" ry="7" fill={ITEMS[id].color} stroke={OUT} strokeWidth="2" transform="rotate(-22 15 19)" />
          <ellipse cx="33" cy="19" rx="9" ry="7" fill={ITEMS[id].color} stroke={OUT} strokeWidth="2" transform="rotate(22 33 19)" />
          <ellipse cx="17" cy="30" rx="6" ry="5" fill={ITEMS[id].color} stroke={OUT} strokeWidth="1.8" />
          <ellipse cx="31" cy="30" rx="6" ry="5" fill={ITEMS[id].color} stroke={OUT} strokeWidth="1.8" />
          <rect x="22" y="14" width="4" height="20" rx="2" fill="#2c221e" />
        </svg>
      );
    case 'bug_ladybug':
      return (
        <svg {...p}>
          <circle cx="24" cy="26" r="13" fill="#e22830" stroke={OUT} strokeWidth="2.2" />
          <path d="M14 18 C17 11, 31 11, 34 18 Z" fill="#222" />
          <path d="M24 18 V39" stroke="#222" strokeWidth="2.2" />
          <circle cx="18" cy="24" r="2.4" fill="#222" /><circle cx="30" cy="24" r="2.4" fill="#222" />
          <circle cx="19" cy="32" r="2" fill="#222" /><circle cx="29" cy="32" r="2" fill="#222" />
        </svg>
      );
    case 'bug_beetle':
      return (
        <svg {...p}>
          <path d="M18 16 C14 8, 18 5, 21 10 M30 16 C34 8, 30 5, 27 10" fill="none" stroke="#3a2214" strokeWidth="3.5" strokeLinecap="round" />
          <ellipse cx="24" cy="29" rx="10" ry="12" fill="#5e3a24" stroke={OUT} strokeWidth="2.2" />
          <path d="M24 21 V41" stroke="#2a180c" strokeWidth="2" />
        </svg>
      );
  }
}

/** Белая мультяшная перчатка-курсор (как в hi_inv_sub.jpg!) */
export function GloveCursor({ size = 44 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" style={{ filter: 'drop-shadow(0 3px 3px rgba(0,0,0,0.42))' }}>
      <g transform="rotate(-128 24 24)">
        <path
          d="M18 40c-5 0-9-4-9-9 0-3 1-5 3-7l8-8c1.4-1.4 3.5-1.2 4.5.3.9 1.3.7 3-.5 4.2L20 24h14c2.2 0 4 1.8 4 4s-1.8 4-4 4h-1c1.2 1.2 1.2 3.2 0 4.4-1 1-2.5 1.4-3.8 1.2-.2 1.5-1.4 2.4-3.2 2.4H18z"
          fill="#ffffff" stroke="#3e302c" strokeWidth="2.4" strokeLinejoin="round"
        />
        <path d="M26 24v7M30 26v6" stroke="#8a7c76" strokeWidth="1.8" strokeLinecap="round" />
      </g>
    </svg>
  );
}
