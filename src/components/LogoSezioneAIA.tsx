interface LogoSezioneAIAProps {
  nome: string;
}

const VIEWBOX_WIDTH = 882;
const VIEWBOX_HEIGHT = 842;
const MAX_TEXT_WIDTH = 816;
const BASE_FONT_SIZE = 43;
const MIN_FONT_SIZE = 24;

export function LogoSezioneAIA({ nome }: LogoSezioneAIAProps) {
  const normalizedName = nome.trim().toLocaleUpperCase('it-IT');
  const estimatedWidth = normalizedName.length * BASE_FONT_SIZE * 0.68
    + Math.max(0, normalizedName.length - 1) * 1.2;
  const fontSize = Math.max(
    MIN_FONT_SIZE,
    Math.min(BASE_FONT_SIZE, BASE_FONT_SIZE * MAX_TEXT_WIDTH / estimatedWidth)
  );
  const textLength = estimatedWidth > MAX_TEXT_WIDTH
    ? MAX_TEXT_WIDTH
    : undefined;

  return (
    <div className="direstats-aia-logo" role="img" aria-label={`Sezione AIA di ${nome}`}>
      <svg
        className="direstats-aia-logo-svg"
        viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <image
          href="/LogoSenzaSfondoaia%20basic.png"
          width={VIEWBOX_WIDTH}
          height={VIEWBOX_HEIGHT}
          preserveAspectRatio="xMidYMid meet"
        />
        <text
          x={VIEWBOX_WIDTH / 2}
          y="806"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="bold"
          fontSize={fontSize}
          letterSpacing="1.2"
          fill="white"
          textLength={textLength}
          lengthAdjust={textLength ? 'spacingAndGlyphs' : undefined}
        >
          {normalizedName}
        </text>
      </svg>
    </div>
  );
}
