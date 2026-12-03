export default function BiblePresentationVerse({ text, fontScale = 1 }) {
    if (!text) return null;
    const fontSize = `clamp(${24 * fontScale}px, ${6 * fontScale}vw, ${34 * fontScale}px)`;

    return (
        <div className="flex w-full flex-col items-center text-center" dir="rtl">
            {text.split('\n').map((line, index) => line.trim() && (
                <div key={index} className="my-[0.1em] w-full">
                    <p data-presentation-verse-line className="font-arabic wrap-break-word whitespace-pre-wrap font-normal leading-[1.9] tracking-normal text-slate-100"
                        style={{ fontSize }}>
                        {line}
                    </p>
                </div>
            ))}
        </div>
    );
}
