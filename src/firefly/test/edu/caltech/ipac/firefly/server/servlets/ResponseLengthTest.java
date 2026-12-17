/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.firefly.server.servlets;

import edu.caltech.ipac.firefly.ConfigTest;
import edu.caltech.ipac.firefly.server.ServCommand;
import edu.caltech.ipac.firefly.server.SrvParam;
import org.json.simple.JSONArray;
import org.json.simple.JSONObject;
import org.json.simple.parser.JSONParser;
import org.junit.Test;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;

import static org.junit.Assert.assertEquals;

/**
 * Replies with non-ASCII text must declare their length in bytes, or the client gets them cut off (FIREFLY-2206).
 * Greek letters are also outside ISO 8859-1, which ServletOutputStream.print() can't write.
 */
public class ResponseLengthTest extends ConfigTest {

    private static final String UNIT = "µm";
    private static final String GREEK = "λ out of range";

    @Test
    public void servCommandReply() throws Exception {
        FakeResponse res = new FakeResponse(new ByteArrayOutputStream());
        ServCommand command = new ServCommand() {
            public String doCommand(SrvParam params) { return "[{\"success\":true,\"data\":\"" + UNIT + "\"}]"; }
        };

        command.processRequest(null, res.proxy, new SrvParam(Map.of()));

        JSONObject entry = (JSONObject) ((JSONArray) parseWholeBody(res)).getFirst();
        assertEquals(UNIT, entry.get("data"));
    }

    @Test
    public void servCommandError() throws Exception {
        FakeResponse res = new FakeResponse(new ByteArrayOutputStream());
        ServCommand command = new ServCommand() {
            public String doCommand(SrvParam params) { throw new IllegalArgumentException(GREEK); }
        };

        command.processRequest(null, res.proxy, new SrvParam(Map.of()));

        JSONObject entry = (JSONObject) ((JSONArray) parseWholeBody(res)).getFirst();
        assertEquals(GREEK, entry.get("error"));
    }

    @Test
    public void commandServiceError() throws Exception {
        FakeResponse res = new FakeResponse(new ByteArrayOutputStream());

        CommandService.sendError(null, res.proxy, Map.of("message", GREEK), 400);

        assertEquals(400, res.status);
        JSONObject error = (JSONObject) ((JSONObject) parseWholeBody(res)).get("error");
        assertEquals(GREEK, error.get("message"));
    }

    @Test
    public void returnMsg() throws Exception {
        FakeResponse res = new FakeResponse(new ByteArrayOutputStream());

        BaseHttpServlet.sendReturnMsg(res.proxy, 200, GREEK, UNIT);

        assertEquals("200::" + GREEK + "::" + UNIT, getWholeBody(res));
    }

    /** @return the body as text, after checking that the declared length is its length in bytes */
    private static String getWholeBody(FakeResponse res) {
        byte[] body = res.body();
        assertEquals(String.valueOf(body.length), res.headers.get("Content-Length"));
        assertEquals("UTF-8", res.headers.get("charset"));
        return new String(body, StandardCharsets.UTF_8);
    }

    private static Object parseWholeBody(FakeResponse res) throws Exception {
        return new JSONParser().parse(getWholeBody(res));
    }
}
