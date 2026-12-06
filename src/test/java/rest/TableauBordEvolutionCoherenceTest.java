package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Random;

import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import dal.TUser;
import rest.service.TableauBordService;

/**
 * Retour du 06/12 (connexion) : la courbe « Evolution du chiffre d'affaires » de l'annee en cours relisait deux annees
 * de ventes a chaque expiration de son cache (3 minutes) : 0,8 s sur la copie, 4,9 s releves a la connexion.
 *
 * <p>
 * Les mois clos (janvier N-1 au mois en cours exclu) sont maintenant gardes en cache long ; seul le mois en cours est
 * relu. Regles verifiees, sur des milliers de jeux tires au hasard (graine fixe) : la courbe rendue est egale, mois par
 * mois, au calcul entier d'une seule requete ; apres 3 minutes, seule la partie du mois en cours est relue, et une
 * vente du mois en cours y apparait ; « Actualiser » relit tout ; un changement de mois relit les mois clos ; une annee
 * close garde l'ancien chemin ; une partie en echec rend la courbe en echec, sans la garder en cache ; jamais de
 * montant negatif quand les ventes sont positives.
 *
 * <p>
 * La base est simulee par un service factice qui applique les memes bornes que la requete (dt_UPDATED dans [debut,
 * fin)), et note chaque lecture.
 */
public class TableauBordEvolutionCoherenceTest {

    private static final ZoneId ZONE = ZoneId.systemDefault();

    /** Une vente close : date de mise a jour et montant net. */
    static final class Vente {
        final LocalDateTime le;
        final long montant;

        Vente(LocalDateTime le, long montant) {
            this.le = le;
            this.montant = montant;
        }
    }

    /** Base simulee : ventes, lectures faites, echec force. */
    static final class Base {
        final List<Vente> ventes = new ArrayList<>();
        final List<LocalDate[]> lectures = new ArrayList<>();
        boolean echecMoisEnCours;

        /** Calcul entier attendu (une seule requete), sans compter de lecture. */
        JSONObject attendu(int annee) {
            boolean e = echecMoisEnCours;
            echecMoisEnCours = false;
            JSONObject o = evolution(annee, null, null);
            lectures.remove(lectures.size() - 1);
            echecMoisEnCours = e;
            return o;
        }

        int empreintes;

        /** Empreinte des ventes closes de [du, au) : nombre et somme des dates (secondes). */
        JSONObject empreinte(LocalDate du, LocalDate au) {
            empreintes++;
            long n = 0, t = 0;
            for (Vente v : ventes) {
                if (!v.le.isBefore(du.atStartOfDay()) && v.le.isBefore(au.atStartOfDay())) {
                    n++;
                    t += v.le.atZone(ZONE).toEpochSecond();
                }
            }
            return new JSONObject().put("nombre", n).put("dates", t);
        }

        JSONObject evolution(int annee, LocalDate du, LocalDate au) {
            lectures.add(new LocalDate[] { du, au });
            if (echecMoisEnCours && du != null) {
                return new JSONObject().put("annee", annee).put("erreur", true);
            }
            LocalDate debut = LocalDate.of(annee - 1, 1, 1);
            LocalDate fin = LocalDate.of(annee + 1, 1, 1);
            if (du != null && du.isAfter(debut)) {
                debut = du;
            }
            if (au != null && au.isBefore(fin)) {
                fin = au;
            }
            long[] n0 = new long[12], n1 = new long[12];
            for (Vente v : ventes) {
                if (!v.le.isBefore(debut.atStartOfDay()) && v.le.isBefore(fin.atStartOfDay())) {
                    (v.le.getYear() == annee ? n0 : n1)[v.le.getMonthValue() - 1] += v.montant;
                }
            }
            JSONArray a0 = new JSONArray(), a1 = new JSONArray();
            for (int i = 0; i < 12; i++) {
                a0.put(n0[i]);
                a1.put(n1[i]);
            }
            return new JSONObject().put("annee", annee).put("mois", a0).put("precedente", a1);
        }
    }

    private static TableauBordRessource ressource(Base base) throws Exception {
        TableauBordRessource r = new TableauBordRessource();
        TableauBordService service = (TableauBordService) Proxy.newProxyInstance(
                TableauBordService.class.getClassLoader(), new Class<?>[] { TableauBordService.class },
                (p, m, args) -> {
                    if ("evolution".equals(m.getName()) && args.length == 1) {
                        return base.evolution((Integer) args[0], null, null);
                    }
                    if ("evolution".equals(m.getName()) && args.length == 3) {
                        return base.evolution((Integer) args[0], (LocalDate) args[1], (LocalDate) args[2]);
                    }
                    if ("empreinteVentesCloses".equals(m.getName())) {
                        return base.empreinte((LocalDate) args[0], (LocalDate) args[1]);
                    }
                    throw new UnsupportedOperationException(m.getName());
                });
        TUser u = new TUser();
        HttpSession session = (HttpSession) Proxy.newProxyInstance(HttpSession.class.getClassLoader(),
                new Class<?>[] { HttpSession.class }, (p, m, args) -> "getAttribute".equals(m.getName()) ? u : null);
        HttpServletRequest requete = (HttpServletRequest) Proxy.newProxyInstance(
                HttpServletRequest.class.getClassLoader(), new Class<?>[] { HttpServletRequest.class },
                (p, m, args) -> "getSession".equals(m.getName()) ? session : null);
        poser(r, "service", service);
        poser(r, "servletRequest", requete);
        return r;
    }

    private static void poser(Object o, String champ, Object valeur) throws Exception {
        Field f = TableauBordRessource.class.getDeclaredField(champ);
        f.setAccessible(true);
        f.set(o, valeur);
    }

    @SuppressWarnings("unchecked")
    private static void viderCache() throws Exception {
        Field f = TableauBordRessource.class.getDeclaredField("CACHE");
        f.setAccessible(true);
        ((Map<String, Object[]>) f.get(null)).clear();
    }

    private static void a(LocalDateTime t) {
        TableauBordRessource.horloge = Clock.fixed(t.atZone(ZONE).toInstant(), ZONE);
    }

    private static JSONObject lire(TableauBordRessource r, Integer annee, int frais) {
        return new JSONObject(r.evolutionCorps(annee, frais == 1));
    }

    /** Compare la courbe rendue au calcul entier (une seule requete sur les deux annees). */
    private static void egal(String cas, JSONObject attendu, JSONObject rendu) {
        assertTrue(rendu.getBoolean("success"), cas + " : courbe en echec");
        assertEquals(attendu.getInt("annee"), rendu.getInt("annee"), cas + " : annee");
        for (String cle : new String[] { "mois", "precedente" }) {
            for (int i = 0; i < 12; i++) {
                long v = rendu.getJSONArray(cle).getLong(i);
                assertEquals(attendu.getJSONArray(cle).getLong(i), v, cas + " : " + cle + " mois " + (i + 1));
                assertTrue(v >= 0, cas + " : montant negatif");
            }
        }
    }

    private static Vente vente(Random h, LocalDate debut, int jours) {
        LocalDate j = debut.plusDays(h.nextInt(Math.max(1, jours)));
        /* bords : minuit pile et derniere seconde du jour */
        int s = h.nextInt(5) == 0 ? 0 : h.nextInt(5) == 0 ? 86_399 : h.nextInt(86_400);
        return new Vente(j.atStartOfDay().plusSeconds(s), 1 + h.nextInt(250_000));
    }

    @AfterEach
    void remettre() throws Exception {
        TableauBordRessource.horloge = Clock.systemDefaultZone();
        viderCache();
    }

    @Test
    void courbeEgaleAuCalculEntierEtSeulLeMoisEnCoursEstRelu() throws Exception {
        Random h = new Random(20261206L);
        for (int cas = 0; cas < 2_000; cas++) {
            viderCache();
            Base base = new Base();
            TableauBordRessource r = ressource(base);
            LocalDate jour = LocalDate.of(2024, 1, 1).plusDays(h.nextInt(4 * 365));
            int an = jour.getYear();
            /* ventes de janvier N-2 a fin N+1 : hors bornes comprises, pour verifier qu'elles restent dehors */
            LocalDate depuis = LocalDate.of(an - 2, 1, 1);
            int n = h.nextInt(400);
            for (int i = 0; i < n; i++) {
                base.ventes.add(vente(h, depuis, 4 * 366));
            }
            /* ventes du 1er du mois a minuit et de la veille a 23:59:59 : la coupure passe entre les deux */
            base.ventes.add(new Vente(jour.withDayOfMonth(1).atStartOfDay(), 1 + h.nextInt(1000)));
            base.ventes.add(new Vente(jour.withDayOfMonth(1).atStartOfDay().minusSeconds(1), 1 + h.nextInt(1000)));
            LocalDateTime t = jour.atTime(h.nextInt(24), h.nextInt(60));
            a(t);
            String nom = "cas " + cas + " (" + t + ")";

            egal(nom, base.attendu(an), lire(r, null, 0));

            /* 3 min plus tard, une vente du mois en cours : seule la partie du mois est relue */
            base.ventes.add(new Vente(t, 1 + h.nextInt(50_000)));
            base.lectures.clear();
            a(t.plusMinutes(3).plusSeconds(1));
            egal(nom + " apres 3 min", base.attendu(an), lire(r, null, 0));
            assertEquals(1, base.lectures.size(), nom + " : une seule lecture apres 3 min");
            assertEquals(jour.withDayOfMonth(1), base.lectures.get(0)[0], nom + " : lecture du mois en cours");
            assertEquals(null, base.lectures.get(0)[1], nom + " : jusqu'a la fin de l'annee");

            /* moins de 3 min : rien n'est relu */
            base.lectures.clear();
            a(t.plusMinutes(4));
            lire(r, null, 0);
            assertEquals(0, base.lectures.size(), nom + " : cache court respecte");

            /* « Actualiser » : les deux parties sont relues */
            base.lectures.clear();
            egal(nom + " actualiser", base.attendu(an), lire(r, null, 1));
            assertEquals(2, base.lectures.size(), nom + " : actualiser relit tout");
        }
    }

    @Test
    void changementDeMoisEtAnneeClose() throws Exception {
        Random h = new Random(612L);
        for (int cas = 0; cas < 500; cas++) {
            viderCache();
            Base base = new Base();
            TableauBordRessource r = ressource(base);
            LocalDate jour = LocalDate.of(2025, 1, 1).plusDays(h.nextInt(3 * 365));
            for (int i = 0; i < 200; i++) {
                base.ventes.add(vente(h, LocalDate.of(jour.getYear() - 2, 1, 1), 4 * 366));
            }
            a(jour.atTime(10, 0));
            lire(r, null, 0);
            /* le mois suivant : la vente d'hier (fin du mois precedent) est passee dans les mois clos */
            LocalDate suivant = jour.withDayOfMonth(1).plusMonths(1);
            base.ventes.add(new Vente(suivant.atStartOfDay().minusMinutes(5), 777));
            a(suivant.atTime(8, 0));
            base.lectures.clear();
            egal("cas " + cas + " mois suivant", base.attendu(suivant.getYear()), lire(r, null, 0));
            assertEquals(2, base.lectures.size(), "cas " + cas + " : nouveau mois, mois clos relus");

            /* annee close : ancien chemin, une seule lecture entiere */
            int close = suivant.getYear() - 1 - h.nextInt(2);
            base.lectures.clear();
            egal("cas " + cas + " annee " + close, base.attendu(close), lire(r, close, 0));
            assertEquals(1, base.lectures.size(), "cas " + cas + " : annee close lue d'un coup");
            assertEquals(null, base.lectures.get(0)[0], "cas " + cas + " : annee close sans coupure");
        }
    }

    /**
     * Contre-verification de Codex (06/12) : une vente close redatee (updateVenteDate change dt_UPDATED) ou une vente
     * importee datee d'un mois clos changeait la courbe sans que les mois clos, en cache long, soient relus : vente
     * comptee deux fois ou manquante jusqu'a 6 h. Apres 3 min, la courbe doit de nouveau egaler le calcul entier.
     */
    @Test
    void venteRedateeOuImporteeDansLesMoisClos() throws Exception {
        Random h = new Random(1206L);
        for (int cas = 0; cas < 2_000; cas++) {
            viderCache();
            Base base = new Base();
            TableauBordRessource r = ressource(base);
            LocalDate jour = LocalDate.of(2024, 1, 1).plusDays(h.nextInt(4 * 365));
            int an = jour.getYear();
            LocalDate debutClos = LocalDate.of(an - 1, 1, 1);
            int joursClos = (int) (jour.withDayOfMonth(1).toEpochDay() - debutClos.toEpochDay());
            for (int i = 0; i < 1 + h.nextInt(300); i++) {
                base.ventes.add(vente(h, debutClos, joursClos));
            }
            LocalDateTime t = jour.atTime(9, 30);
            a(t);
            lire(r, null, 0);
            String mutation;
            int k = h.nextInt(base.ventes.size());
            Vente v = base.ventes.get(k);
            switch (h.nextInt(4)) {
            case 0: /* redatee a aujourd'hui (vente d'assurance, retour du 29/11 au 06/12) */
                base.ventes.set(k, new Vente(t.minusMinutes(1), v.montant));
                mutation = "redatee au jour";
                break;
            case 1: /* redatee d'un mois clos a un autre mois clos */
                base.ventes.set(k, vente(h, debutClos, joursClos));
                mutation = "redatee entre mois clos";
                break;
            case 2: /* importee, datee d'un mois clos */
                base.ventes.add(vente(h, debutClos, joursClos));
                mutation = "importee";
                break;
            default: /* supprimee */
                base.ventes.remove(k);
                mutation = "supprimee";
            }
            a(t.plusMinutes(3).plusSeconds(1));
            egal("cas " + cas + " (" + t + ", vente " + mutation + ")", base.attendu(an), lire(r, null, 0));
        }
    }

    @Test
    void partieEnEchecRendLaCourbeEnEchecSansLaGarder() throws Exception {
        Base base = new Base();
        base.ventes.add(new Vente(LocalDateTime.of(2026, 12, 3, 9, 0), 1000));
        TableauBordRessource r = ressource(base);
        a(LocalDateTime.of(2026, 12, 6, 12, 0));
        base.echecMoisEnCours = true;
        JSONObject o = lire(r, null, 0);
        assertFalse(o.getBoolean("success"), "partie en echec : courbe en echec");
        assertTrue(o.optBoolean("erreur"), "drapeau erreur");
        base.echecMoisEnCours = false;
        base.lectures.clear();
        egal("apres echec", base.attendu(2026), lire(r, null, 0));
        assertEquals(1, base.lectures.size(), "partie en echec non gardee : relue ; mois clos gardes");
    }
}
