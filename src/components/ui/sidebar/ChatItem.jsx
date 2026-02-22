export default function ChatItem({ title }) {
  return (
    <div className="px-3 py-2 rounded-lg cursor-pointer hover:bg-white/20 transition">
      <p className="text-sm truncate">{title}</p>
    </div>
  )
}