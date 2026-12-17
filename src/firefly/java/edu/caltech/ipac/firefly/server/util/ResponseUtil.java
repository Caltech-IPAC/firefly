/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.firefly.server.util;

import jakarta.servlet.ServletOutputStream;
import jakarta.servlet.http.HttpServletResponse;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

public class ResponseUtil {

    /**
     * Send text as the whole response body, encoded as UTF-8. The content length is the number of bytes: with
     * the number of characters, a reply with non-ASCII text would be cut off.
     * @param res the response, with its status already set
     * @param contentType the mime type, without a charset
     * @param text the body
     * @throws IOException if the response can't be written
     */
    public static void sendText(HttpServletResponse res, String contentType, String text) throws IOException {
        byte[] body = text.getBytes(StandardCharsets.UTF_8);
        res.setContentType(contentType);
        res.setCharacterEncoding(StandardCharsets.UTF_8.name());
        res.setContentLength(body.length);
        try (ServletOutputStream out = res.getOutputStream()) {
            out.write(body);
        }
    }
}
