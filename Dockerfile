FROM node:20-alpine

WORKDIR /app

COPY package*.json ./

RUN npm install --onnxruntime-node-install-cuda=skip


COPY . .

RUN rm -rf .next node_modules/.cache

RUN npm run build

EXPOSE 3000

CMD ["npm", "start"]