/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.util;

import java.util.Map;

/**
 * Java 24+ ships a jaxp.properties with much stricter XML parser limits than Java 21.  With them, a VOTable
 * holding more than ~100,000 escaped characters (e.g. the {@code &amp;} in an access URL on every row of an
 * SIA or TAP result) fails with JAXP00010003.  This puts back the Java 21 defaults, which still guard against
 * entity-expansion attacks.  A limit already set as a system property (-D...) is left alone.
 */
public class XmlParserLimits {

    private static final Map<String, String> JAVA_21_DEFAULTS = Map.of(
            "jdk.xml.entityExpansionLimit", "64000",
            "jdk.xml.totalEntitySizeLimit", "50000000",
            "jdk.xml.maxGeneralEntitySizeLimit", "0",
            "jdk.xml.maxParameterEntitySizeLimit", "1000000",
            "jdk.xml.entityReplacementLimit", "3000000",
            "jdk.xml.elementAttributeLimit", "10000",
            "jdk.xml.maxElementDepth", "0"
    );

    /**
     * Set the Java 21 default for each XML limit not already set as a system property.
     * Safe to call more than once.  The parser reads these when it is created, so call this before parsing.
     */
    public static void useJava21Defaults() {
        JAVA_21_DEFAULTS.forEach((key, value) -> {
            if (System.getProperty(key) == null) System.setProperty(key, value);
        });
    }
}
