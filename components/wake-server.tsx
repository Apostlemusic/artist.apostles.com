/**
 * Wakes the API server (Render free plan sleeps after ~15 min idle and takes
 * up to a minute to start) the moment the site is opened. Rendered in <head>
 * so the ping fires while the HTML is still loading — before React, before
 * login — and the server is warming up while the visitor reads the page.
 * no-cors: we don't need the response, only for the request to reach Render.
 */
const API = (process.env.NEXT_PUBLIC_API_URL || "https://server-apostle-com.onrender.com").replace(/\/+$/, "")

export default function WakeServer() {
  const js = `try{fetch(${JSON.stringify(API + "/health")},{mode:"no-cors",cache:"no-store",keepalive:true}).catch(function(){})}catch(e){}`
  return (
    <>
      <link rel="preconnect" href={API} />
      <script dangerouslySetInnerHTML={{ __html: js }} />
    </>
  )
}
