FROM node:20-alpine
WORKDIR /app
# heif-convert, used to turn HEIC uploads into JPEGs the browser can show; vipsthumbnail, for gallery thumbnails;
# exiftool, for the title and caption of photos without a written description
RUN apk add --no-cache libheif-tools vips-tools exiftool
COPY . .
ENV PORT=8080
EXPOSE 8080
CMD ["node", "server/server.js"]
