FROM maven:3.9.9-eclipse-temurin-17 AS build
WORKDIR /app
COPY ["InvoiceGate SprigBoot/pom.xml", "./pom.xml"]
RUN mvn dependency:go-offline -B
COPY ["InvoiceGate SprigBoot/src", "./src"]
RUN mvn package -DskipTests -B

FROM eclipse-temurin:17-jre-jammy
WORKDIR /app
COPY --from=build /app/target/*.jar app.jar
RUN mkdir -p /app/data/uploads
ENV SERVER_PORT=8080
EXPOSE 8080
ENTRYPOINT ["sh", "-c", "java -Dserver.port=${PORT:-8080} -jar app.jar"]
