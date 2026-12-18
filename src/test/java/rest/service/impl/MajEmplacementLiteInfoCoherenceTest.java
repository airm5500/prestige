package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TFamille;
import dal.TUser;
import dal.TZoneGeographique;
import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Random;
import javax.persistence.EntityManager;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import rest.service.FicheArticleService;
import rest.service.LogService;
import rest.service.dto.UpdateProduit;

/**
 * Demande 84 (equipe mobile, 17/12) : POST v1/fichearticle/produit/update-lite-info, regles de la mise a jour vues
 * depuis le service, sur 5 000 cas tires au hasard (graine fixe).
 * <ul>
 * <li>produit absent (id inconnu, vide, blanc ou null) : refus « Ce produit n'existe plus. », aucune ecriture, aucune
 * ligne de journal (avant : NullPointerException, erreur 500) ;</li>
 * <li>rayonId fourni mais inconnu (dont ALL) : refus « Emplacement inconnu. », RIEN d'ecrit, pas meme l'EAN ou le
 * colisage envoyes avec (avant : emplacement vide et 202) ;</li>
 * <li>rayonId absent, vide ou blanc : emplacement inchange ;</li>
 * <li>rayonId connu : emplacement = cette zone ; autres champs selon leurs regles (EAN si non vide, colisage : null =
 * inchange, 0 ou moins = efface) ;</li>
 * <li>rayonId a un caractere pres (espaces autour) : refuse, meme si MariaDB, qui ignore les espaces finaux en
 * comparaison, retrouve la zone (l'EntityManager d'essai fait de meme) ;</li>
 * <li>codes geo rayon et reserve (regles du 29/11, point 6) : jamais ecrits sur un refus ; sinon ecrits sauf conflit
 * avec un autre produit ;</li>
 * <li>refusLiteInfo (controle de la ressource) donne toujours le meme verdict que la mise a jour ;</li>
 * <li>journal : exactement une ligne MODIFICATION_FICHE_PRODUIT, au nom de l'utilisateur et sur le produit vise, si
 * quelque chose a change et l'utilisateur est connu ; aucune sinon.</li>
 * </ul>
 * Le service est appele tel quel, avec un EntityManager et un journal d'essai (aucune base).
 */
public class MajEmplacementLiteInfoCoherenceTest {

    private static final String[] ZONES = { "Z-A", "Z-B", "Z-C", "1", "11126191448891128894" };
    /* a un caractere pres : espaces (MariaDB ignore les finaux) et casse (collation _ci) retrouveraient la zone */
    private static final String[] ZONES_INCONNUES = { "ALL", "all", "Z-INCONNUE", "0", " Z-A", "Z-A ", "1 ", "Z-B\t",
            "z-a", "Z-c ", "Z-\u00c0", "Z-\u00e0 " };
    /* codes geo : PRIS1 (rayon) porte par P0, et parfois aussi par P2 (doublon historique) ; PRIS2 (reserve) par P1 */
    private static final String[] CODES = { null, "", "  ", "A1", " b2 ", "PRIS1", "pris1 ", "PRIS2", "C3",
            "x".repeat(49), " " + "y".repeat(50), "z".repeat(51) };

    /** Comme une collation _ci : accents ignores. */
    private static String sansAccent(String v) {
        return java.text.Normalizer.normalize(v, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "");
    }

    private static String brut(String v) {
        return v == null ? "null" : "[" + v + "]";
    }

    private static String vide(String v) {
        return v == null ? "" : v.trim();
    }

    /** Etat brut d'un produit (null et vide distincts, espaces gardes), pour comparer avant / apres. */
    private static String etat(TFamille f) {
        return f.getCodeEanFabriquant() + "|" + f.getIntCOLISAGE() + "|"
                + (f.getLgZONEGEOID() == null ? "null" : f.getLgZONEGEOID().getLgZONEGEOID()) + "|"
                + brut(f.getStrCODEGEOARTICLE()) + "|" + brut(f.getStrCODEGEOARTICLERESERVE());
    }

    /** Etat tel que le journal le voit (codes geo : vide et null se valent). */
    private static String etatJournal(TFamille f) {
        return f.getCodeEanFabriquant() + "|" + f.getIntCOLISAGE() + "|"
                + (f.getLgZONEGEOID() == null ? "null" : f.getLgZONEGEOID().getLgZONEGEOID()) + "|"
                + vide(f.getStrCODEGEOARTICLE()) + "|" + vide(f.getStrCODEGEOARTICLERESERVE());
    }

    /** Vrai si un autre produit porte deja ce code dans cette colonne (requete des conflits). */
    private static boolean porteParUnAutre(Map<String, TFamille> produits, String id, boolean reserve, String c) {
        return produits.values().stream().anyMatch(f -> !f.getLgFAMILLEID().equals(id)
                && c.equalsIgnoreCase(vide(reserve ? f.getStrCODEGEOARTICLERESERVE() : f.getStrCODEGEOARTICLE())));
    }

    /**
     * Valeur brute attendue d'un code geo apres la mise a jour (regles du 29/11, point 6) : null = inchange ; code deja
     * porte par le produit (casse et espaces ignores) = accepte ; porte par un autre produit = inchange ; sinon ecrit
     * sans espaces autour (rayon : vide garde vide ; reserve : vide -> null, 50 caracteres au plus).
     */
    private static String codeAttendu(Map<String, TFamille> produits, String id, boolean reserve, String envoye,
            String actuel) {
        if (envoye == null) {
            return actuel;
        }
        String c = envoye.trim();
        boolean conflit = !c.isEmpty() && !(actuel != null && actuel.trim().equalsIgnoreCase(c))
                && porteParUnAutre(produits, id, reserve, c);
        if (conflit) {
            return actuel;
        }
        if (!reserve) {
            return c;
        }
        return c.isEmpty() ? null : c.substring(0, Math.min(50, c.length()));
    }

    @Test
    @DisplayName("Demande 84 : produit inconnu, emplacement inconnu ou absent, sur 5 000 cas tires au hasard")
    public void reglesSurCasTiresAuHasard() throws Exception {
        Random r = new Random(84_1712L);
        int refusProduit = 0;
        int refusEmplacement = 0;
        int changes = 0;
        int inchanges = 0;
        for (int cas = 0; cas < 5000; cas++) {
            final int numero = cas;
            /* le monde : 5 zones, 6 produits, chacun dans une zone ou sans zone */
            Map<String, TZoneGeographique> zones = new HashMap<>();
            for (String z : ZONES) {
                TZoneGeographique zg = new TZoneGeographique(z);
                zg.setStrLIBELLEE("RAYON " + z);
                zones.put(z, zg);
            }
            Map<String, TFamille> produits = new HashMap<>();
            for (int i = 0; i < 6; i++) {
                TFamille f = new TFamille("P" + i);
                f.setIntCIP("100000" + i);
                f.setStrNAME("PRODUIT " + i);
                f.setLgZONEGEOID(r.nextInt(5) == 0 ? null : zones.get(ZONES[r.nextInt(ZONES.length)]));
                f.setCodeEanFabriquant(r.nextBoolean() ? null : "EAN" + r.nextInt(1000));
                f.setIntCOLISAGE(r.nextBoolean() ? null : 1 + r.nextInt(48));
                f.setStrCODEGEOARTICLE(i == 0 || (i == 2 && r.nextBoolean()) ? "PRIS1"
                        : r.nextInt(3) == 0 ? null : r.nextBoolean() ? "" : "G" + i);
                f.setStrCODEGEOARTICLERESERVE(i == 1 ? "PRIS2" : r.nextBoolean() ? null : "R" + i);
                produits.put(f.getLgFAMILLEID(), f);
            }
            List<String> merges = new ArrayList<>();
            List<Object[]> journal = new ArrayList<>();
            FicheArticleServiceImpl service = service(produits, zones, merges, journal);

            /* la demande */
            UpdateProduit u = new UpdateProduit();
            int p = r.nextInt(10);
            String id = p < 6 ? "P" + p : new String[] { "P-INCONNU", "", "  ", null }[p - 6];
            u.setId(id);
            /* 5 zones connues, puis chaque identifiant inconnu, puis absent / vide / blanc */
            int z = r.nextInt(ZONES.length + ZONES_INCONNUES.length + 5);
            int n = ZONES.length + ZONES_INCONNUES.length;
            String rayon = z < ZONES.length ? ZONES[z]
                    : z < n ? ZONES_INCONNUES[z - ZONES.length] : new String[] { null, "", " ", "\t", null }[z - n];
            u.setRayonId(rayon);
            u.setCodeEanFabriquant(r.nextInt(3) == 0 ? null : r.nextBoolean() ? "" : "NEW" + r.nextInt(1000));
            u.setColisage(r.nextInt(3) == 0 ? null : r.nextInt(30) - 5);
            u.setCodeGeoArticle(CODES[r.nextInt(CODES.length)]);
            u.setCodeGeoReserve(CODES[r.nextInt(CODES.length)]);
            TUser user = r.nextInt(4) == 0 ? null : new TUser("U1", "e2e", "e2e");
            if (user != null) {
                user.setStrFIRSTNAME("Essai");
                user.setStrLASTNAME("E2E");
            }

            Map<String, String> avant = new HashMap<>();
            produits.forEach((k, f) -> avant.put(k, etat(f)));
            TFamille avantCible = id == null || !produits.containsKey(id) ? null : copie(produits.get(id));
            String journalAvant = avantCible == null ? null : etatJournal(avantCible);
            Map<String, TFamille> monde = new HashMap<>();
            produits.forEach((k, f) -> monde.put(k, copie(f)));
            String verdictControle = service.refusLiteInfo(u);
            assertEquals(0, merges.size(), "le controle n'ecrit rien");
            String verdict = service.updateProduitLiteInfo(u, user);
            assertEquals(verdictControle, verdict, "controle et mise a jour d'accord, cas " + numero);

            TFamille cible = id == null ? null : produits.get(id);
            boolean rayonFourni = rayon != null && !rayon.trim().isEmpty();
            if (cible == null) {
                assertEquals(FicheArticleService.PRODUIT_INCONNU, verdict, "cas " + numero);
                refusProduit++;
            } else if (rayonFourni && !zones.containsKey(rayon)) {
                /* inconnu a un caractere pres, meme si la recherche (comme MariaDB) le retrouverait */
                assertEquals(FicheArticleService.EMPLACEMENT_INCONNU, verdict, "cas " + numero + " rayon=" + rayon);
                refusEmplacement++;
            } else {
                assertNull(verdict, "cas " + numero);
            }
            if (verdict != null) {
                /* rien d'ecrit, sur aucun produit, aucune trace */
                assertEquals(0, merges.size(), "aucune ecriture sur un refus, cas " + numero);
                assertEquals(0, journal.size(), "aucune ligne de journal sur un refus, cas " + numero);
                produits.forEach(
                        (k, f) -> assertEquals(avant.get(k), etat(f), "produit " + k + " intact, cas " + numero));
                continue;
            }
            /* succes : une ecriture, sur le produit vise seulement */
            assertEquals(List.of(id), merges, "une seule ecriture, sur le produit vise, cas " + numero);
            String[] a = avant.get(id).split("\\|", -1);
            String eanAttendu = u.getCodeEanFabriquant() != null && !u.getCodeEanFabriquant().isEmpty()
                    ? u.getCodeEanFabriquant() : a[0];
            String colisageAttendu = u.getColisage() == null ? a[1]
                    : u.getColisage() > 0 ? String.valueOf(u.getColisage()) : "null";
            String zoneAttendue = rayonFourni ? rayon : a[2];
            String geoAttendu = codeAttendu(monde, id, false, u.getCodeGeoArticle(), avantCible.getStrCODEGEOARTICLE());
            String reserveAttendue = codeAttendu(monde, id, true, u.getCodeGeoReserve(),
                    avantCible.getStrCODEGEOARTICLERESERVE());
            String attendu = eanAttendu + "|" + colisageAttendu + "|" + zoneAttendue + "|" + brut(geoAttendu) + "|"
                    + brut(reserveAttendue);
            assertEquals(attendu, etat(cible),
                    "cas " + numero + " " + brut(u.getCodeGeoArticle()) + " / " + brut(u.getCodeGeoReserve()));
            produits.forEach((k, f) -> {
                if (!k.equals(id)) {
                    assertEquals(avant.get(k), etat(f), "autre produit " + k + " intact");
                }
            });
            boolean change = !Objects.equals(journalAvant, etatJournal(cible));
            /*
             * EAN fabricant, colisage, emplacement et codes geo sont des champs suivis du journal (ModificationFiche)
             */
            assertEquals(change && user != null ? 1 : 0, journal.size(),
                    "journal, cas " + numero + " " + avant.get(id) + " -> " + etat(cible));
            if (!journal.isEmpty()) {
                Object[] l = journal.get(0);
                assertEquals(user, l[0], "journal au nom de l'utilisateur");
                assertEquals(id, l[1], "journal sur le produit vise");
                assertEquals(dal.enumeration.TypeLog.MODIFICATION_FICHE_PRODUIT, l[3], "type du journal");
            }
            if (change) {
                changes++;
            } else {
                inchanges++;
            }
        }
        /* le tirage couvre bien chaque branche */
        assertTrue(refusProduit > 300 && refusEmplacement > 300 && changes > 300 && inchanges > 10,
                refusProduit + " / " + refusEmplacement + " / " + changes + " / " + inchanges);
    }

    /** Service reel, branche sur un EntityManager et un journal d'essai. */
    private static FicheArticleServiceImpl service(Map<String, TFamille> produits, Map<String, TZoneGeographique> zones,
            List<String> merges, List<Object[]> journal) throws Exception {
        EntityManager em = (EntityManager) Proxy.newProxyInstance(EntityManager.class.getClassLoader(),
                new Class<?>[] { EntityManager.class }, (o, m, args) -> {
                    switch (m.getName()) {
                    case "find":
                        if (args[1] == null) {
                            throw new IllegalArgumentException("id null");
                        }
                        if (args[0] == TFamille.class) {
                            return produits.get(args[1]);
                        }
                        if (args[0] == TZoneGeographique.class) {
                            /* comme MariaDB (PAD SPACE) : les espaces finaux sont ignores en comparaison */
                            /*
                             * comme MariaDB (PAD SPACE, collation _ci) : espaces finaux et casse ignores ; et comme
                             * EclipseLink sous Payara : l'entite rendue porte l'identifiant demande
                             */
                            String demande = (String) args[1];
                            String cle = sansAccent(demande.replaceAll(" +$", ""));
                            return zones.entrySet().stream()
                                    .filter(e -> sansAccent(e.getKey().replaceAll(" +$", "")).equalsIgnoreCase(cle))
                                    .map(e -> {
                                        TZoneGeographique z = new TZoneGeographique(demande);
                                        z.setStrLIBELLEE(e.getValue().getStrLIBELLEE());
                                        return z;
                                    }).findFirst().orElse(null);
                        }
                        throw new UnsupportedOperationException("find " + args[0]);
                    case "createNativeQuery":
                        if (((String) args[0]).contains("t_zone_geographique")) {
                            return requeteZoneExacte((String) args[0], zones);
                        }
                        return requeteConflit((String) args[0], produits);
                    case "merge":
                        merges.add(((TFamille) args[0]).getLgFAMILLEID());
                        return args[0];
                    default:
                        throw new UnsupportedOperationException(m.getName());
                    }
                });
        LogService log = (LogService) Proxy.newProxyInstance(LogService.class.getClassLoader(),
                new Class<?>[] { LogService.class }, (o, m, args) -> {
                    if ("journaliser".equals(m.getName()) && args.length == 6) {
                        journal.add(args);
                        return null;
                    }
                    throw new UnsupportedOperationException(m.getName());
                });
        FicheArticleServiceImpl s = new FicheArticleServiceImpl();
        poser(s, "em", em);
        poser(s, "logService", log);
        return s;
    }

    /** Requete des conflits de codes geo : les autres produits qui portent ce code (casse et espaces ignores). */
    private static javax.persistence.Query requeteConflit(String sql, Map<String, TFamille> produits) {
        boolean reserve = sql.contains(FicheArticleServiceImpl.COLONNE_GEO_RESERVE);
        Object[] parametres = new Object[3];
        return (javax.persistence.Query) Proxy.newProxyInstance(javax.persistence.Query.class.getClassLoader(),
                new Class<?>[] { javax.persistence.Query.class }, (o, m, args) -> {
                    switch (m.getName()) {
                    case "setParameter":
                        parametres[(Integer) args[0]] = args[1];
                        return o;
                    case "getResultList":
                        String code = String.valueOf(parametres[1]);
                        String exclu = String.valueOf(parametres[2]);
                        List<Object[]> l = new ArrayList<>();
                        produits.values().stream().filter(f -> !f.getLgFAMILLEID().equals(exclu))
                                .filter(f -> code.equalsIgnoreCase(
                                        vide(reserve ? f.getStrCODEGEOARTICLERESERVE() : f.getStrCODEGEOARTICLE())))
                                .forEach(f -> l.add(new Object[] { f.getIntCIP(), f.getStrNAME() }));
                        return l;
                    default:
                        throw new UnsupportedOperationException(m.getName());
                    }
                });
    }

    /** Existence binaire d'une zone (identifiant a l'octet pres). */
    private static javax.persistence.Query requeteZoneExacte(String sql, Map<String, TZoneGeographique> zones) {
        /* la requete doit porter le controle binaire, sur le meme identifiant aux deux places */
        assertTrue(sql.contains("BINARY z.lg_ZONE_GEO_ID = BINARY ?2") && sql.contains("z.lg_ZONE_GEO_ID = ?1"), sql);
        Object[] parametres = new Object[3];
        return (javax.persistence.Query) Proxy.newProxyInstance(javax.persistence.Query.class.getClassLoader(),
                new Class<?>[] { javax.persistence.Query.class }, (o, m, args) -> {
                    switch (m.getName()) {
                    case "setParameter":
                        parametres[(Integer) args[0]] = args[1];
                        return o;
                    case "getResultList":
                        assertEquals(parametres[1], parametres[2], "meme identifiant aux deux places");
                        List<Object> l = new ArrayList<>();
                        if (zones.containsKey(String.valueOf(parametres[2]))) {
                            l.add(parametres[2]);
                        }
                        return l;
                    default:
                        throw new UnsupportedOperationException(m.getName());
                    }
                });
    }

    private static TFamille copie(TFamille f) {
        TFamille c = new TFamille(f.getLgFAMILLEID());
        c.setStrCODEGEOARTICLE(f.getStrCODEGEOARTICLE());
        c.setStrCODEGEOARTICLERESERVE(f.getStrCODEGEOARTICLERESERVE());
        c.setCodeEanFabriquant(f.getCodeEanFabriquant());
        c.setIntCOLISAGE(f.getIntCOLISAGE());
        c.setLgZONEGEOID(f.getLgZONEGEOID());
        return c;
    }

    private static void poser(Object cible, String champ, Object valeur) throws Exception {
        Field f = FicheArticleServiceImpl.class.getDeclaredField(champ);
        f.setAccessible(true);
        f.set(cible, valeur);
    }
}
