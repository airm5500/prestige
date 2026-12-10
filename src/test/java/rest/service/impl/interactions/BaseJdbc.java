package rest.service.impl.interactions;

import java.io.IOException;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.persistence.EntityManager;
import javax.persistence.Query;

/**
 * Pour les tests sur la copie locale de la base (jamais une base de production) : connexion JDBC par le fichier
 * d'options des tests d'ecran (%USERPROFILE%/.prestige-e2e.cnf) et EntityManager minimal qui joue les requetes natives
 * telles que le service les ecrit (parametres ?1, ?2...). Le pilote est celui du serveur (TINYINT(1) rendu en Boolean).
 */
final class BaseJdbc {

    private static final Pattern PARAM = Pattern.compile("\\?(\\d+)");

    private BaseJdbc() {
    }

    /** Base des tests (DB_TEST), null si le poste n'est pas prepare : le test est alors ignore. */
    static String base() {
        String b = System.getenv("DB_TEST");
        return b == null || b.isBlank() || !Files.isRegularFile(options()) ? null : b.trim();
    }

    static Path options() {
        return Paths.get(System.getProperty("user.home"), ".prestige-e2e.cnf");
    }

    static Connection connexion(String base) throws IOException, SQLException {
        Map<String, String> o = new HashMap<>();
        for (String l : Files.readAllLines(options(), StandardCharsets.UTF_8)) {
            int i = l.indexOf('=');
            if (i > 0) {
                o.put(l.substring(0, i).trim(), l.substring(i + 1).trim().replaceAll("^['\"]|['\"]$", ""));
            }
        }
        String url = "jdbc:mysql://" + o.getOrDefault("host", "127.0.0.1") + ":" + o.getOrDefault("port", "3306") + "/"
                + base + "?useUnicode=true&characterEncoding=UTF-8&useSSL=false";
        Connection c = DriverManager.getConnection(url, o.get("user"), o.get("password"));
        c.setAutoCommit(true);
        return c;
    }

    static EntityManager em(Connection cx) {
        return em(cx, null);
    }

    /** apres : appele apres chaque lecture (requete, parametres), pour intercaler une action concurrente. */
    static EntityManager em(Connection cx, java.util.function.BiConsumer<String, Map<Integer, Object>> apres) {
        return (EntityManager) Proxy.newProxyInstance(BaseJdbc.class.getClassLoader(),
                new Class<?>[] { EntityManager.class }, (o, m, a) -> {
                    if ("createNativeQuery".equals(m.getName()) && a.length == 1) {
                        return requete(cx, (String) a[0], apres);
                    }
                    throw new UnsupportedOperationException(m.getName());
                });
    }

    private static Query requete(Connection cx, String sql,
            java.util.function.BiConsumer<String, Map<Integer, Object>> apres) {
        Map<Integer, Object> p = new HashMap<>();
        int[] borne = { 0, -1 };
        return (Query) Proxy.newProxyInstance(BaseJdbc.class.getClassLoader(), new Class<?>[] { Query.class },
                (o, m, a) -> {
                    switch (m.getName()) {
                    case "setParameter":
                        p.put((Integer) a[0], a[1]);
                        return o;
                    case "setFirstResult":
                        borne[0] = (Integer) a[0];
                        return o;
                    case "setMaxResults":
                        borne[1] = (Integer) a[0];
                        return o;
                    case "executeUpdate":
                        try (PreparedStatement ps = preparer(cx, sql, p, borne)) {
                            return ps.executeUpdate();
                        }
                    case "getResultList":
                        List<Object> l = lire(cx, sql, p, borne);
                        if (apres != null) {
                            apres.accept(sql, p);
                        }
                        return l;
                    case "getSingleResult":
                        List<Object> r = lire(cx, sql, p, borne);
                        return r.isEmpty() ? null : r.get(0);
                    default:
                        throw new UnsupportedOperationException(m.getName());
                    }
                });
    }

    private static PreparedStatement preparer(Connection cx, String sql, Map<Integer, Object> p, int[] borne)
            throws SQLException {
        Matcher mt = PARAM.matcher(sql);
        List<Integer> ordre = new ArrayList<>();
        StringBuffer sb = new StringBuffer();
        while (mt.find()) {
            ordre.add(Integer.parseInt(mt.group(1)));
            mt.appendReplacement(sb, "?");
        }
        mt.appendTail(sb);
        if (borne[1] >= 0) {
            sb.append(" LIMIT ").append(borne[0]).append(", ").append(borne[1]);
        }
        PreparedStatement ps = cx.prepareStatement(sb.toString());
        for (int i = 0; i < ordre.size(); i++) {
            Object v = p.get(ordre.get(i));
            ps.setObject(i + 1, v instanceof Date ? new Timestamp(((Date) v).getTime()) : v);
        }
        return ps;
    }

    private static List<Object> lire(Connection cx, String sql, Map<Integer, Object> p, int[] borne)
            throws SQLException {
        List<Object> r = new ArrayList<>();
        try (PreparedStatement ps = preparer(cx, sql, p, borne); ResultSet rs = ps.executeQuery()) {
            int n = rs.getMetaData().getColumnCount();
            // Comme Hibernate sur le serveur (NonUniqueDiscoveredSqlAliasException) : deux colonnes de meme nom
            // refusees
            java.util.Set<String> noms = new java.util.HashSet<>();
            for (int i = 1; i <= n; i++) {
                if (!noms.add(rs.getMetaData().getColumnLabel(i).toLowerCase())) {
                    throw new IllegalStateException(
                            "Colonne en double dans une requete native : " + rs.getMetaData().getColumnLabel(i));
                }
            }
            while (rs.next()) {
                if (n == 1) {
                    r.add(rs.getObject(1));
                } else {
                    Object[] l = new Object[n];
                    for (int i = 0; i < n; i++) {
                        l[i] = rs.getObject(i + 1);
                    }
                    r.add(l);
                }
            }
        }
        return r;
    }

    /** Une valeur (premiere colonne de la premiere ligne) en texte, "" si aucune. */
    static String q(Connection cx, String sql) throws SQLException {
        try (PreparedStatement ps = cx.prepareStatement(sql); ResultSet rs = ps.executeQuery()) {
            return rs.next() && rs.getObject(1) != null ? texte(rs.getObject(1)) : "";
        }
    }

    /** Toutes les lignes, colonnes jointes par « | », lignes par « \n ». */
    static String lignes(Connection cx, String sql) throws SQLException {
        StringBuilder sb = new StringBuilder();
        try (PreparedStatement ps = cx.prepareStatement(sql); ResultSet rs = ps.executeQuery()) {
            int n = rs.getMetaData().getColumnCount();
            while (rs.next()) {
                for (int i = 1; i <= n; i++) {
                    sb.append(i > 1 ? "|" : "").append(texte(rs.getObject(i)));
                }
                sb.append('\n');
            }
        }
        return sb.toString();
    }

    /** Le pilote rend parfois CONCAT en octets. */
    static String texte(Object o) {
        return o instanceof byte[] ? new String((byte[]) o, StandardCharsets.UTF_8) : String.valueOf(o);
    }

    static int exec(Connection cx, String sql) throws SQLException {
        try (PreparedStatement ps = cx.prepareStatement(sql)) {
            return ps.executeUpdate();
        }
    }
}
