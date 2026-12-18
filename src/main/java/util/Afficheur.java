/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package util;

import com.fazecast.jSerialComm.SerialPort;

import java.io.IOException;
import java.io.OutputStream;
import java.util.function.LongSupplier;
import java.util.logging.Level;
import java.util.logging.Logger;
import toolkits.utils.jdom;

/**
 *
 * @author kkoffi
 */
public class Afficheur {

    private static final Logger LOG = Logger.getLogger(Afficheur.class.getName());
    private static Afficheur INSTANCE = null;
    private static final String PORT_NUM = jdom.com_port_displayer;

    /** Port de l'afficheur : le port serie reel, ou un faux port dans les tests. */
    interface Port {

        boolean isOpen();

        void open();

        void close();

        void write(char c) throws IOException;
    }

    private final String portNum;
    private final Port port;
    private final LongSupplier horloge;

    public static Afficheur getInstance() {
        if (INSTANCE == null) {
            INSTANCE = new Afficheur();
        }
        return INSTANCE;
    }

    private Afficheur() {
        this.portNum = PORT_NUM;
        this.port = portSerie(PORT_NUM);
        this.horloge = System::currentTimeMillis;
    }

    /** Tests : un faux port et une horloge en millisecondes. */
    Afficheur(String portNum, Port port, LongSupplier horloge) {
        this.portNum = portNum;
        this.port = port;
        this.horloge = horloge;
    }

    private static Port portSerie(String portNum) {
        if (!org.apache.commons.lang3.StringUtils.isNoneEmpty(portNum)) {
            return null;
        }
        try {
            SerialPort serialPort = SerialPort.getCommPort(portNum);
            OutputStream outStream = serialPort.getOutputStream();
            return new Port() {
                @Override
                public boolean isOpen() {
                    return serialPort.isOpen();
                }

                @Override
                public void open() {
                    serialPort.openPort();
                }

                @Override
                public void close() {
                    serialPort.closePort();
                }

                @Override
                public void write(char c) throws IOException {
                    outStream.write(c);
                }
            };
        } catch (Exception e) {
            LOG.log(Level.SEVERE, e.getLocalizedMessage());
            return null;
        }
    }

    /*
     * Afficheur debranche (Ferke, 18/12) : une ligne GRAVE par caractere, 40 par article, 102 760 dans la journee ; le
     * journal du serveur tournait toutes les 35 a 60 minutes et cachait les vraies erreurs. Desormais : une ligne au
     * debut de la panne, puis au plus un rappel toutes les 10 minutes avec le nombre d'echecs tus, et une ligne quand
     * l'afficheur revient. Une ligne a afficher s'arrete au premier caractere en echec.
     */
    static final long RAPPEL_MS = 10 * 60 * 1000L;
    private boolean enPanne;
    private long dernierSignal;
    private long debutPanne;
    private int tus;

    private synchronized void signalerEchec(String cause) {
        long maintenant = horloge.getAsLong();
        if (!enPanne) {
            enPanne = true;
            debutPanne = maintenant;
            dernierSignal = maintenant;
            tus = 0;
            LOG.log(Level.SEVERE,
                    "Afficheur client injoignable (port {0}) : {1} ; rappel au plus toutes les 10 minutes",
                    new Object[] { portNum, cause });
            return;
        }
        tus++;
        if (maintenant - dernierSignal >= RAPPEL_MS) {
            LOG.log(Level.SEVERE,
                    "Afficheur client toujours injoignable (port {0}) depuis {1} min : {2} \u00e9chec(s) tus ({3})",
                    new Object[] { portNum, (maintenant - debutPanne) / 60000, tus, cause });
            dernierSignal = maintenant;
            tus = 0;
        }
    }

    private synchronized void signalerSucces() {
        if (enPanne) {
            enPanne = false;
            LOG.log(Level.INFO, "Afficheur client de nouveau joignable (port {0}) apr\u00e8s {1} min",
                    new Object[] { portNum, (horloge.getAsLong() - debutPanne) / 60000 });
        }
    }

    /** Un caractere a l'afficheur ; faux si l'ecriture a echoue (port debranche). */
    private boolean ecrire(char envoie) {
        if (!org.apache.commons.lang3.StringUtils.isNoneEmpty(portNum)) {
            return true;
        }
        open();
        try {
            port.write(envoie);
            signalerSucces();
            return true;
        } catch (Exception e) {
            signalerEchec(e.getLocalizedMessage());
            close();
            return false;
        }
    }

    public void communique(char envoie) {
        ecrire(envoie);
    }

    /**
     * Méthode de fermeture des flux et port.
     */
    public void close() {
        try {
            port.close();
        } catch (Exception e) {
            signalerEchec(e.getLocalizedMessage());
        }

    }

    public void open() {
        try {
            if (!port.isOpen()) {
                port.open();
            }

        } catch (Exception e) {
            signalerEchec(e.getLocalizedMessage());

        }
    }

    public void affichage(String data, String position) {
        open();
        String remain = "";
        try {
            for (int i = 0; i < (20 - data.length()); i++) {
                remain += " ";
            }
            if (position.equals("begin")) {
                data = remain + data;
            } else {
                data = data + remain;
            }
            envoyer(data);
        } catch (Exception e) {
            signalerEchec(e.getLocalizedMessage());
        }
    }

    public void affichage(String data) {
        open();
        String remain = "";
        try {
            for (int i = 0; i < (20 - data.length()); i++) {
                remain += " ";
            }
            data = data + remain;
            envoyer(data);
        } catch (Exception e) {
            signalerEchec(e.getLocalizedMessage());
        }
    }

    /** Les caracteres de la ligne, jusqu'au premier echec (inutile d'insister sur un port debranche). */
    private void envoyer(String data) {
        for (String tab1 : data.split("")) {
            if (!ecrire(tab1.charAt(0))) {
                return;
            }
        }
    }
}
