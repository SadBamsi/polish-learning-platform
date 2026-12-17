# T1c. Правка после проверки запуска

В `server/src/app.ts` вызов `Fastify({ logger: false, disableRequestLogging: true })` выводит предупреждение об устаревании опции `disableRequestLogging` (Fastify 5.12.10). При `logger: false` опция не нужна. Замени на `Fastify({ logger: false })`. Больше ничего не меняй. Верни `server/src/app.ts` целиком.
