// The home page's four care-point icons, from Iconsax (iconsax.io) in its
// "Bulk" style: a faded shape with a solid detail on top. The user asked for
// Iconsax rather than lucide-react here, because lucide's thin outlines are
// what AI-made sites tend to use (2026-12-16). The paths are copied from the
// iconsax-react package (MIT licence) instead of installing it, since only
// four icons are needed and that package was last updated in 2022.
// They draw in currentColor, so the parent's text colour sets their colour.

function IconsaxBulkIcon({ className, children }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" className={className}>
      {children}
    </svg>
  );
}

// Iconsax "message-text-1": every step explained.
export function MessageTextIcon({ className }) {
  return (
    <IconsaxBulkIcon className={className}>
      <path
        opacity=".4"
        d="M2 12.97V6.99C2 4.23 4.24 2 7 2h10c2.76 0 5 2.23 5 4.99v6.98c0 2.75-2.24 4.98-5 4.98h-1.5c-.31 0-.61.15-.8.4l-1.5 1.99c-.66.88-1.74.88-2.4 0l-1.5-1.99c-.16-.22-.52-.4-.8-.4H7c-2.76 0-5-2.23-5-4.98v-1Z"
      />
      <path d="M17 8.75H7c-.41 0-.75-.34-.75-.75s.34-.75.75-.75h10c.41 0 .75.34.75.75s-.34.75-.75.75ZM13 13.75H7c-.41 0-.75-.34-.75-.75s.34-.75.75-.75h6c.41 0 .75.34.75.75s-.34.75-.75.75Z" />
    </IconsaxBulkIcon>
  );
}

// Iconsax "emoji-happy": gentle with kids. (Its "happyemoji" has no eyes in
// the Bulk style, so it read as a plain circle.)
export function HappyEmojiIcon({ className }) {
  return (
    <IconsaxBulkIcon className={className}>
      <path
        opacity=".4"
        d="M16.19 2H7.81C4.17 2 2 4.17 2 7.81v8.37C2 19.83 4.17 22 7.81 22h8.37c3.64 0 5.81-2.17 5.81-5.81V7.81C22 4.17 19.83 2 16.19 2Z"
      />
      <path d="M15.5 10.131a1.88 1.88 0 1 0 0-3.76 1.88 1.88 0 0 0 0 3.76ZM8.5 10.131a1.88 1.88 0 1 0 0-3.76 1.88 1.88 0 0 0 0 3.76ZM15.6 12.922H8.4c-.7 0-1.27.57-1.27 1.28 0 2.69 2.19 4.88 4.88 4.88s4.88-2.19 4.88-4.88c-.01-.7-.59-1.28-1.29-1.28Z" />
    </IconsaxBulkIcon>
  );
}

// Iconsax "shield-tick": clean and careful.
export function ShieldTickIcon({ className }) {
  return (
    <IconsaxBulkIcon className={className}>
      <path
        opacity=".4"
        d="m10.96 2.059-5.5 2.06c-1.05.4-1.91 1.64-1.91 2.77v8.1c0 .81.53 1.88 1.18 2.36l5.5 4.11c.97.73 2.56.73 3.53 0l5.5-4.11c.65-.49 1.18-1.55 1.18-2.36v-8.1c0-1.12-.86-2.37-1.91-2.76l-5.5-2.06c-.56-.22-1.5-.22-2.07-.01Z"
      />
      <path d="M10.658 14.231c-.19 0-.38-.07-.53-.22l-1.61-1.61a.754.754 0 0 1 0-1.06c.29-.29.77-.29 1.06 0l1.08 1.08 3.77-3.77c.29-.29.77-.29 1.06 0 .29.29.29.77 0 1.06l-4.3 4.3c-.15.15-.34.22-.53.22Z" />
    </IconsaxBulkIcon>
  );
}

// Iconsax "people": care for the whole family.
export function PeopleIcon({ className }) {
  return (
    <IconsaxBulkIcon className={className}>
      <path
        opacity=".4"
        d="M17.53 7.77a.739.739 0 0 0-.21 0 2.874 2.874 0 0 1-2.78-2.88C14.54 3.3 15.83 2 17.43 2c1.59 0 2.89 1.29 2.89 2.89a2.89 2.89 0 0 1-2.79 2.88ZM20.792 14.7c-1.12.75-2.69 1.03-4.14.84.38-.82.58-1.73.59-2.69 0-1-.22-1.95-.64-2.78 1.48-.2 3.05.08 4.18.83 1.58 1.04 1.58 2.75.01 3.8ZM6.438 7.77c.07-.01.14-.01.21 0a2.874 2.874 0 0 0 2.78-2.88C9.428 3.3 8.138 2 6.538 2c-1.59 0-2.89 1.29-2.89 2.89a2.89 2.89 0 0 0 2.79 2.88ZM6.551 12.85c0 .97.21 1.89.59 2.72-1.41.15-2.88-.15-3.96-.86-1.58-1.05-1.58-2.76 0-3.81 1.07-.72 2.58-1.01 4-.85-.41.84-.63 1.79-.63 2.8Z"
      />
      <path d="M12.12 15.87a1.13 1.13 0 0 0-.26 0 3.425 3.425 0 0 1-3.31-3.43c0-1.9 1.53-3.44 3.44-3.44 1.9 0 3.44 1.54 3.44 3.44 0 1.86-1.46 3.37-3.31 3.43ZM8.87 17.94c-1.51 1.01-1.51 2.67 0 3.67 1.72 1.15 4.54 1.15 6.26 0 1.51-1.01 1.51-2.67 0-3.67-1.71-1.15-4.53-1.15-6.26 0Z" />
    </IconsaxBulkIcon>
  );
}
