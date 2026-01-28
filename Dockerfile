FROM node:22
WORKDIR /workdir

COPY . .
WORKDIR /workdir/next-app
RUN npm install
RUN npm run build
CMD ["npm", "run", "start"]
EXPOSE 3000