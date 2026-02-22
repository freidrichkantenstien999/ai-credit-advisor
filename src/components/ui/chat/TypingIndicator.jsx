export default function TypingIndicator() {
  return (
    <div className="flex gap-1 px-4 py-2 text-white/80">
      <span className="animate-bounce">•</span>
      <span className="animate-bounce [animation-delay:150ms]">•</span>
      <span className="animate-bounce [animation-delay:300ms]">•</span>
    </div>
  )
}
