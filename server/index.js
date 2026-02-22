import express from "express"
import cors from "cors"


const app = express()
const PORT = 3001

app.use(cors())
app.use(express.json())

// Handle CORS preflight requests
app.options("/chat", (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*")
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS")
  res.setHeader("Access-Control-Allow-Headers", "Content-Type")
  res.sendStatus(204)
})

app.post("/chat", async (req, res) => {
  try {
    const { messages } = req.body

    res.setHeader("Access-Control-Allow-Origin", "*")
    res.setHeader("Content-Type", "text/event-stream")
    res.setHeader("Cache-Control", "no-cache")
    res.setHeader("Connection", "keep-alive")
    res.flushHeaders()

    // LM Studio endpoint
    const lmResponse = await fetch("http://127.0.0.1:1234/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "meta-llama-3.1-8b-instruct",
        messages,
        stream: true,
      }),
    })

    const reader = lmResponse.body.getReader()
    const decoder = new TextDecoder()

    let buffer = ""

    while (true) {
      const { value, done } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })

      const lines = buffer.split("\n")
      buffer = lines.pop() // keep partial line for next iteration

      for (const line of lines) {
        if (!line.startsWith("data:")) continue

        const payload = line.replace("data:", "").trim()

        if (payload === "[DONE]") {
          res.write("data: [DONE]\n\n")
          res.end()
          return
        }

        try {
          const json = JSON.parse(payload)
          const token = json.choices?.[0]?.delta?.content
          if (token) {
            // Forward token to frontend
            res.write(`data: ${JSON.stringify({ content: token })}\n\n`)
          }
        } catch {
          // Ignore malformed / partial chunks
        }
      }
    }

    // Ensure stream ends
    res.write("data: [DONE]\n\n")
    res.end()
  } catch (err) {
    console.error("LM Studio streaming error:", err)
    res.write("data: [DONE]\n\n")
    res.end()
  }
})

app.listen(PORT, () => {
  console.log(`✅ Backend running at http://localhost:${PORT}`)
})
