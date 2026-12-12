// Veg / Non-veg indicator (FSSAI-style square mark used across Indian menus).
export default function DietMark({ isVeg = false, size = 14, className = "" }) {
  const color = isVeg ? "#16a34a" : "#dc2626";
  const label = isVeg ? "Veg" : "Non-veg";
  return (
    <span
      aria-label={label}
      className={`inline-grid shrink-0 place-items-center bg-transparent ${className}`}
      role="img"
      style={{
        width: size,
        height: size,
        border: `1.5px solid ${color}`,
        borderRadius: 3,
      }}
      title={label}
    >
      <span
        aria-hidden="true"
        style={{
          width: "48%",
          height: "48%",
          backgroundColor: color,
          borderRadius: isVeg ? "50%" : 0,
          clipPath: isVeg ? undefined : "polygon(50% 6%, 94% 94%, 6% 94%)",
        }}
      />
    </span>
  );
}
