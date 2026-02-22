import { useState } from "react"
import { Button } from "./button"
import { Input } from "./input"
import { Card, CardContent } from "./card"

export default function Chat() {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState("")

  async function sendMessage() {
    if (!input.trim()) return

    const newMessages = [
      ...messages,
      { role: "user", content: input }
    ]

    setMessages(newMessages)
    setInput("")

    const res = await fetch("http://localhost:3001/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        messages: newMessages
      })
    })

    const data = await res.json()

    const assistantMessage =
      data.choices?.[0]?.message

    if (assistantMessage) {
      setMessages([...newMessages, assistantMessage])
    }
  }

  return (
  <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-indigo-600 via-purple-600 to-pink-600">
    <div className="w-full max-w-2xl bg-white/90 backdrop-blur rounded-2xl shadow-2xl flex flex-col">

      {/* Header */}
      <div className="p-4 text-center border-b">
        <h1 className="text-2xl font-bold text-gray-800">
          Diddyblud 💳 Credit Card Advisor
        </h1>
        <p className="text-sm text-gray-500">
          Smart advice. No bank bias.
        </p>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.map((m, i) => (
          <div
            key={i}
            className={`max-w-[80%] px-4 py-2 rounded-xl text-sm ${
              m.role === "user"
                ? "ml-auto bg-indigo-600 text-white"
                : "mr-auto bg-gray-200 text-gray-800"
            }`}
          >
            {m.content}
          </div>
        ))}
      </div>

      {/* Input */}
      <div className="p-4 border-t flex gap-2">
        <input
          className="flex-1 rounded-lg border px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about the best credit card for you..."
        />
        <button
          onClick={sendMessage}
          className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition"
        >
          Send
        </button>
      </div>

    </div>
  </div>
)

}
