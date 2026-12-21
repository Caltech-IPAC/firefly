/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.firefly.server.servlets;

import jakarta.servlet.ServletOutputStream;
import jakarta.servlet.WriteListener;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletResponse;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Records what the code under test sets on the response; the body goes to the given stream. */
public class FakeResponse implements InvocationHandler {
    public int status = 200;
    public final Map<String, String> headers = new HashMap<>();
    public final List<Cookie> cookies = new ArrayList<>();
    private final OutputStream out;
    private boolean committed;

    public final HttpServletResponse proxy = (HttpServletResponse) Proxy.newProxyInstance(
            FakeResponse.class.getClassLoader(), new Class[]{HttpServletResponse.class}, this);

    public FakeResponse(OutputStream out) { this.out = out; }

    public byte[] body() { return out instanceof ByteArrayOutputStream b ? b.toByteArray() : new byte[0]; }

    @Override
    public Object invoke(Object proxy, Method m, Object[] args) throws Throwable {
        switch (m.getName()) {
            case "setStatus" -> status = (int) args[0];
            case "setContentType" -> headers.put("Content-Type", (String) args[0]);
            case "setCharacterEncoding" -> headers.put("charset", (String) args[0]);
            case "setContentLength", "setContentLengthLong" -> headers.put("Content-Length", String.valueOf(args[0]));
            case "setHeader", "addHeader" -> headers.put((String) args[0], (String) args[1]);
            case "addCookie" -> cookies.add((Cookie) args[0]);
            case "isCommitted" -> { return committed; }
            case "reset" -> {
                if (committed) throw new IllegalStateException("committed");
                status = 200; headers.clear(); cookies.clear();
                if (out instanceof ByteArrayOutputStream b) b.reset();
            }
            case "getOutputStream" -> { return servletStream(); }
            default -> {
                if (m.getReturnType() == boolean.class) return false;
                if (m.getReturnType() == int.class) return 0;
            }
        }
        return null;
    }

    private ServletOutputStream servletStream() {
        return new ServletOutputStream() {
            @Override public boolean isReady() { return true; }
            @Override public void setWriteListener(WriteListener l) {}
            @Override public void write(int b) throws IOException { write(new byte[]{(byte) b}, 0, 1); }
            @Override public void write(byte[] b, int off, int len) throws IOException {
                committed = true;
                out.write(b, off, len);
            }
        };
    }
}
