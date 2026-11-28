
# syntax=docker/dockerfile:1

# ==========================================
# Этап 1. Сборка React + Vite
# ==========================================
FROM node:22-alpine AS build

WORKDIR /app

# Копируем файлы зависимостей
COPY package.json package-lock.json* ./

# Устанавливаем зависимости
# Если package-lock.json есть, используем npm ci
# Если его нет, используем npm install
RUN --mount=type=cache,target=/root/.npm \
    if [ -f package-lock.json ]; then \
        npm ci --include=dev; \
    else \
        npm install --include=dev; \
    fi

# Копируем исходный код и конфигурации
COPY . .

# Собираем приложение
RUN npm run build


# ==========================================
# Этап 2. Nginx
# ==========================================
FROM nginx:1.27-alpine AS production

# Удаляем стандартную конфигурацию Nginx
RUN rm -f /etc/nginx/conf.d/default.conf

# Копируем конфигурацию Nginx
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Копируем собранное React-приложение
COPY --from=build /app/dist/ /usr/share/nginx/html/

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
