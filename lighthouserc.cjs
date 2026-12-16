{
  "ci": {
    "collect": {
      "startServerCommand": "SITE_DIR=dist PORT=3130 node server.js",
      "startServerReadyPattern": "3130",
      "url": [
        "http://localhost:3130/",
        "http://localhost:3130/nosotros",
        "http://localhost:3130/proyectos",
        "http://localhost:3130/contacto"
      ],
      "numberOfRuns": 2,
      "settings": {
        "preset": "desktop",
        "chromeFlags": "--no-sandbox --headless=new",
        "locale": "es"
      }
    },
    "assert": {
      "assertions": {
        "categories:performance": ["error", { "minScore": 0.9, "aggregationMethod": "median-run" }],
        "categories:accessibility": ["error", { "minScore": 0.95, "aggregationMethod": "median-run" }],
        "categories:best-practices": ["warn", { "minScore": 0.9, "aggregationMethod": "median-run" }],
        "categories:seo": ["warn", { "minScore": 0.9, "aggregationMethod": "median-run" }]
      }
    },
    "upload": { "target": "filesystem", "outputDir": ".lighthouseci" }
  }
}
