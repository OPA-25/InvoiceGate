package com.invoicegate.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

    @Bean
    public OpenAPI invoiceGateOpenAPI() {
        return new OpenAPI()
                .info(new Info()
                        .title("InvoiceGate API")
                        .description("Checks every invoice before money leaves. AI Invoice Extraction & Deterministic Verification API.")
                        .version("1.0.0"));
    }
}
