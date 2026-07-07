FROM node:20-alpine

# Build tools needed to compile the better-sqlite3 native addon (node-gyp)
RUN apk add --no-cache python3 make g++

WORKDIR /app

# Directory for the persistent SQLite database (mounted as a volume)
RUN mkdir -p /app/data

# Copy package files
COPY package.json package-lock.json ./

# Install dependencies
RUN npm ci --production=false

# Copy source
COPY . .

# Build frontend
RUN npm run build

# Expose ports
EXPOSE 3000 3001

# Start both servers. `trap 'kill 0'` forwards SIGTERM/SIGINT to the whole
# process group so `docker stop` shuts down both processes cleanly.
CMD ["sh", "-c", "trap 'kill 0' EXIT INT TERM; node server.js & npx vite preview --host 0.0.0.0 --port 3000"]
