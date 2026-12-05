import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import dgram from "dgram";
import helmet from "helmet";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import { USERSCRIPT_CODE } from "./utils/userscript";
import { assertSafeOutboundTarget } from "./utils/networkSecurity";

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Trust proxy headers for express-rate-limit behind reverse proxy
  app.set("trust proxy", 1);

  // Basic security: hide Express signature
  app.disable("x-powered-by");

  // Basic security, performance, and cross-origin setup
  const isProd = process.env.NODE_ENV === "production";
  app.use(helmet({
    contentSecurityPolicy: isProd ? {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          "'unsafe-eval'",
          "https://esm.sh",
          "https://cdn.tailwindcss.com",
          "https://unpkg.com",
          "https://cdn.jsdelivr.net"
        ],
        styleSrc: [
          "'self'",
          "'unsafe-inline'",
          "https://fonts.googleapis.com"
        ],
        fontSrc: [
          "'self'",
          "data:",
          "blob:",
          "https://fonts.gstatic.com",
          "https://cdn.jsdelivr.net",
          "https://fastly.jsdelivr.net",
          "https://raw.githubusercontent.com"
        ],
        imgSrc: [
          "'self'",
          "data:",
          "blob:",
          "https:"
        ],
        connectSrc: [
          "'self'",
          "wss:",
          "ws:",
          "https://cdn.jsdelivr.net",
          "https://fastly.jsdelivr.net",
          "https://raw.githubusercontent.com",
          "https://dynamodb.ca-central-1.amazonaws.com",
          "https://dynamodb.sa-east-1.amazonaws.com",
          "https://dynamodb.us-west-2.amazonaws.com",
          "https://dynamodb.eu-west-2.amazonaws.com",
          "https://dynamodb.eu-central-1.amazonaws.com",
          "https://dynamodb.eu-west-3.amazonaws.com",
          "https://dynamodb.eu-north-1.amazonaws.com",
          "https://dynamodb.ap-south-1.amazonaws.com",
          "https://dynamodb.ap-southeast-1.amazonaws.com",
          "https://dynamodb.ap-northeast-1.amazonaws.com",
          "https://dynamodb.ap-northeast-2.amazonaws.com",
          "https://dynamodb.ap-southeast-2.amazonaws.com",
          "https://dynamodb.ap-east-1.amazonaws.com",
          "https://dynamodb.af-south-1.amazonaws.com",
          "https://www.baidu.com",
          "https://www.google.com.tw",
          "https://www.google.com",
          "https://my.ippure.com",
          "https://ipwho.is",
          "https://ipapi.co",
          "https://www.cloudflare.com",
          "https://api.ipify.org",
          "https://api6.ipify.org",
          "https://ip6.seeip.org",
          "https://ipv6.icanhazip.com",
          "https://edns.ip-api.com",
          "https://speed.cloudflare.com",
          "https://cachefly.cachefly.net",
          "https://mirrors.ustc.edu.cn",
          "https://mirrors.nju.edu.cn",
          "https://speedtest.selectel.ru",
          "https://speedtest.tele2.kz",
          "https://fsn1-speed.hetzner.com",
          "https://hel1-speed.hetzner.com",
          "https://ping.online.net",
          "https://nj-us-ping.vultr.com",
          "https://lax-ca-us-ping.vultr.com",
          "https://sgp-ping.vultr.com",
          "https://hnd-jp-ping.vultr.com",
          "https://syd-au-ping.vultr.com",
          "https://registry.khronos.org"
        ],
        workerSrc: ["'self'", "blob:"],
        childSrc: ["'self'", "blob:"],
        frameSrc: ["'self'"],
        frameAncestors: ["'self'", "https://aistudio.google.com", "https://*.google.com", "https://*.googleusercontent.com", "https://*.run.app"],
        objectSrc: ["'none'"],
        upgradeInsecureRequests: [],
      }
    } : false,
    xFrameOptions: false,
    crossOriginEmbedderPolicy: false // Disabled to allow external resources
  }));

  // Dynamic Whitelist CORS Configuration to avoid Wildcard credential errors
  const whitelist = [
    "http://localhost:3000",
    "http://localhost:5173",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:5173"
  ];
  const corsOptions: cors.CorsOptions = {
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, postman, curl)
      if (!origin) {
        return callback(null, true);
      }
      const isAllowedLocal = whitelist.indexOf(origin) !== -1 || origin.startsWith("http://localhost:") || origin.startsWith("http://127.0.0.1:");
      const isAllowedCloud = origin.includes("run.app") || origin.includes("google.com") || origin.includes("googleusercontent.com");
      if (isAllowedLocal || isAllowedCloud) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"]
  };
  app.use(cors(corsOptions));

  // Parsers must be placed before any route definition
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ extended: true, limit: "50mb" }));

  // Lightweight health check endpoint for CI smoke tests and reverse proxies
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      uptimeSeconds: Math.round(process.uptime()),
    });
  });

  // Serve the userscript dynamically for 1-click installation
  app.get("/api/bypass.user.js", (req, res) => {
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.send(USERSCRIPT_CODE);
  });

  app.get("/api/udp-status", async (req, res) => {
    try {
      if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_VERSION) {
        return res.json({ supported: false });
      }
      const client = dgram.createSocket('udp4');
      await new Promise<void>((resolve, reject) => {
        client.send(Buffer.from('ping'), 53, '8.8.8.8', (err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        });
      });
      client.close();
      res.json({ supported: true });
    } catch {
      res.json({ supported: false });
    }
  });

  // Generalized proxy route to bypass CORS (TCP fetch or UDP DNS/Ping mapping)
  const apiLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 1500, // Limit each IP to 1500 requests per `window` (here, per 1 minute)
    message: { error: 'Too many  requests, please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.post("/api/proxy", apiLimiter, async (req, res) => {
    const { url, method = "GET", headers = {}, body, timeout = 15000 } = req.body ?? {};

    if (typeof url !== "string" || !url.trim()) {
      return res.status(400).json({ error: "URL is required" });
    }

    const safeTimeout =
      typeof timeout === "number" && Number.isFinite(timeout)
        ? Math.min(Math.max(timeout, 1000), 30000)
        : 15000;
    const normalizedMethod =
      typeof method === "string" && /^[a-zA-Z]+$/.test(method)
        ? method.toUpperCase()
        : "GET";

    const targetCheck = await assertSafeOutboundTarget(url);
    if (!targetCheck.allowed || !targetCheck.url) {
      return res.status(targetCheck.status).json({ error: targetCheck.error || "Target URL blocked" });
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), safeTimeout);

    try {
      const proxyHeaders: Record<string, string> = {};
      if (headers && typeof headers === "object" && !Array.isArray(headers)) {
        for (const [k, v] of Object.entries(headers as Record<string, unknown>)) {
          if (typeof v === "string") {
            const lowerKey = k.toLowerCase();
            if (lowerKey !== "host" && lowerKey !== "origin" && lowerKey !== "referer") {
              proxyHeaders[k] = v;
            }
          }
        }
      }

      // Extract client's real IP address
      let clientIp = ((req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '').split(',')[0].trim();
      if (clientIp.startsWith('::ffff:')) {
        clientIp = clientIp.substring(7);
      }
      const isLocalIp = !clientIp || clientIp === '::1' || clientIp === '127.0.0.1';
      const targetIpForLookup = isLocalIp ? '' : clientIp;

      const parsedUrl = targetCheck.url;
      const parsedHost = parsedUrl.hostname.toLowerCase();
      const parsedPath = parsedUrl.pathname.toLowerCase();

      // Handle special IP geolocation queries using exact hostname matching
      // 1. my.ippure.com/v1/info
      if (parsedHost === "my.ippure.com") {
        try {
          const geoResponse = await fetch(`https://ipwho.is/${targetIpForLookup}`, { signal: controller.signal });
          const geoData = await geoResponse.json();
          if (geoData && geoData.success) {
            const ippureResult = {
              ip: geoData.ip,
              asn: geoData.connection?.asn || null,
              asOrganization: geoData.connection?.org || geoData.connection?.isp || "",
              country: geoData.country || "",
              countryCode: geoData.country_code || "",
              region: geoData.region || "",
              regionCode: geoData.region_code || "",
              city: geoData.city || "",
              timezone: geoData.timezone?.id || "",
              longitude: String(geoData.longitude || ""),
              latitude: String(geoData.latitude || ""),
              userAgent: req.headers['user-agent'] || ""
            };
            clearTimeout(timeoutId);
            return res.json({
              status: 200,
              data: JSON.stringify(ippureResult)
            });
          }
        } catch (err: unknown) {
          const errMsg = err instanceof Error ? err.message : String(err);
          console.error("Special ippure proxy mapping failed:", errMsg);
        }
      }

      // 2. ipwho.is
      if (parsedHost === "ipwho.is" && (parsedPath === "/" || parsedPath === "")) {
        try {
          const geoResponse = await fetch(`https://ipwho.is/${targetIpForLookup}`, { signal: controller.signal });
          const geoData = await geoResponse.json();
          clearTimeout(timeoutId);
          return res.json({
            status: 200,
            data: JSON.stringify(geoData)
          });
        } catch (err: unknown) {
          const errMsg = err instanceof Error ? err.message : String(err);
          console.error("Special ipwho.is proxy mapping failed:", errMsg);
        }
      }

      // 3. ipapi.co/json
      if (parsedHost === "ipapi.co" && parsedPath.startsWith("/json")) {
        try {
          const urlWithIp = targetIpForLookup ? `https://ipapi.co/${targetIpForLookup}/json/` : `https://ipapi.co/json/`;
          const geoResponse = await fetch(urlWithIp, { signal: controller.signal });
          const geoData = await geoResponse.json();
          clearTimeout(timeoutId);
          return res.json({
            status: 200,
            data: JSON.stringify(geoData)
          });
        } catch (err: unknown) {
          const errMsg = err instanceof Error ? err.message : String(err);
          console.error("Special ipapi.co proxy mapping failed:", errMsg);
        }
      }

      // 4. api.ipify.org
      if (parsedHost === "api.ipify.org") {
        clearTimeout(timeoutId);
        const ipAddress = isLocalIp ? "127.0.0.1" : clientIp;
        const resultData = parsedUrl.searchParams.get("format") === "json" ? JSON.stringify({ ip: ipAddress }) : ipAddress;
        return res.json({
          status: 200,
          data: resultData
        });
      }

      // 5. cloudflare trace
      if ((parsedHost === "www.cloudflare.com" || parsedHost === "cloudflare.com") && parsedPath === "/cdn-cgi/trace") {
        try {
          const traceResponse = await fetch(parsedUrl.toString(), { signal: controller.signal, redirect: "manual" });
          const traceText = await traceResponse.text();
          const lines = traceText.split('\n');
          const ipAddress = isLocalIp ? "127.0.0.1" : clientIp;

          let clientLoc = "XX";
          try {
            const geoResponse = await fetch(`https://ipwho.is/${targetIpForLookup}`, { signal: controller.signal });
            const geoData = await geoResponse.json();
            if (geoData && geoData.success && geoData.country_code) {
              clientLoc = geoData.country_code;
            }
          } catch { /* ignore */ }

          const mappedLines = lines.map(line => {
            if (line.startsWith('ip=')) return `ip=${ipAddress}`;
            if (line.startsWith('loc=')) return `loc=${clientLoc}`;
            return line;
          });

          clearTimeout(timeoutId);
          return res.json({
            status: 200,
            data: mappedLines.join('\n')
          });
        } catch (err: unknown) {
          const errMsg = err instanceof Error ? err.message : String(err);
          console.error("Special cloudflare trace proxy mapping failed:", errMsg);
        }
      }

      // Safe outbound HTTP(S) proxy fetch with manual redirect verification
      let currentUrl = parsedUrl.toString();
      let response: Response | null = null;
      let redirected = false;
      const maxRedirects = 3;

      for (let hop = 0; hop <= maxRedirects; hop++) {
        const fetchBody =
          ["GET", "HEAD"].includes(normalizedMethod) || hop > 0
            ? undefined
            : typeof body === "string"
              ? body
              : body !== undefined
                ? JSON.stringify(body)
                : undefined;

        response = await fetch(currentUrl, {
          method: hop > 0 ? "GET" : normalizedMethod,
          headers: proxyHeaders,
          body: fetchBody,
          redirect: "manual",
          signal: controller.signal
        });

        const isRedirect = response.status >= 300 && response.status < 400;
        const location = response.headers.get("location");
        if (isRedirect && location) {
          if (hop === maxRedirects) {
            clearTimeout(timeoutId);
            return res.status(502).json({ error: "Too many redirects" });
          }
          const nextUrl = new URL(location, currentUrl).toString();
          const redirectCheck = await assertSafeOutboundTarget(nextUrl);
          if (!redirectCheck.allowed || !redirectCheck.url) {
            clearTimeout(timeoutId);
            return res.status(redirectCheck.status).json({ error: redirectCheck.error || "Redirect target blocked" });
          }
          currentUrl = redirectCheck.url.toString();
          redirected = true;
          continue;
        }
        break;
      }

      if (!response) {
        clearTimeout(timeoutId);
        return res.status(502).json({ error: "No response received from upstream." });
      }

      const text = normalizedMethod === "HEAD" ? "" : await response.text();
      clearTimeout(timeoutId);

      res.json({
        status: response.status,
        data: text,
        redirected,
        finalUrl: currentUrl
      });
    } catch (e: unknown) {
      clearTimeout(timeoutId);
      const errName = e instanceof Error ? e.name : '';
      const errMsg = e instanceof Error ? e.message : '';
      console.error("Proxy error:", errName, errMsg);
      res.status(500).json({ error: errName === 'AbortError' ? 'Request Timeout' : errMsg || "Proxy error" });
    }
  });

  // Global Error Handler for stability
  app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled Server Error:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*all', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
