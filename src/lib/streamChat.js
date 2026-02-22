export async function streamChat({
  messages,
  signal,
  onToken,
  onDone,
  onError,
}) {
  let doneCalled = false

  const safeDone = () => {
    if (!doneCalled) {
      doneCalled = true
      onDone()
    }
  }

  try {
    const response = await fetch("http://localhost:3001/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages }),
      signal,
    })

    if (!response.body) {
      throw new Error("No response body")
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()

    let buffer = ""

    while (true) {
      const { value, done } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })

      const lines = buffer.split("\n")
      buffer = lines.pop()

      for (const line of lines) {
        if (!line.startsWith("data:")) continue

        const payload = line.replace("data:", "").trim()

        if (payload === "[DONE]") {
          safeDone()
          return
        }

        try {
          const json = JSON.parse(payload)

          // ✅ THIS IS THE IMPORTANT LINE
          if (json.content) {
            onToken(json.content)
          }
        } catch {
          // ignore malformed chunk
        }
      }
    }

    safeDone()
  } catch (err) {
    if (err.name !== "AbortError") {
      onError(err)
    }
  }
}
